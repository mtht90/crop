import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { scene } from '../core/render';
import { loadScene } from '../core/assets';

/**
 * What makes each field a place of its own: light, colours of the plants, a floor painted for every stage (ponds, drifts, petals)
 * and little scenes ("sets") of models standing around the field. Every stage of a theme shows other sets in another arrangement.
 * Models: assets/scene (Sketchfab, CC BY and CC0, see README).
 */
export interface Look {
  sky: [string, string]; hemi: number; low: number; hemiK: number; sun: number; sunK: number; haze: number;
  /** colour given to leaves, grass, flowers and how much of it */ leaf?: Tint; grass?: Tint; flower?: Tint; snow?: number;
  /** how many of the small plants: flowers, grass, clover and ferns, mushrooms, bushes */ plants?: Partial<Record<'flower' | 'grass' | 'low' | 'mush' | 'bush' | 'rock', number>>;
  air: 'petal' | 'leaf' | 'snow' | 'fire' | 'dust' | 'none'; airColor: number;
  /** highlights in the ground texture */ hi?: [string, string];
  floor: Floor; /** big ones stand outside the field, the first is always in view at the start */ big: string[]; sets: string[];
  /** models that close the field instead of trees: name, size, how many */ rim?: [string, number, number, number][];
  /** single small things all over the field: name, smallest and largest size, how many */ bits?: [string, number, number, number][];
  sea?: boolean;
}
type Tint = [number, number, number?]; // colour, amount, glow
interface Floor { tuft?: [string, string]; specks?: [string[], number, number]; ripple?: string; drift?: string; pond?: [string, string, string] }

export const LOOKS: Record<string, Look> = {
  meadow: { sky: ['#8fcdfb', '#e4f4ff'], hemi: 0xf6fbff, low: 0xc6e6b0, hemiK: 2, sun: 0xfff4e4, sunK: 2.2, haze: 0xff9cc3, air: 'petal', airColor: 0xffc4dc,
    floor: { tuft: ['#7cc46c', '#d6f5a8'], specks: [['#ffffff', '#ffd0e2', '#fff2a0'], 900, 0.05] },
    bits: [['sunflower', 1, 1.5, 16]], big: ['mill', 'cottage'], sets: ['well', 'cart', 'sunflowers', 'fence', 'picnic', 'rocks'] },
  beach: { sky: ['#6cc6f8', '#e2f7ff'], hemi: 0xf4fbff, low: 0xf0e2c0, hemiK: 2.05, sun: 0xfff4dc, sunK: 2.3, haze: 0x8fe0ff, grass: [0xb8d878, 0.4], plants: { flower: 0.15, grass: 0.3, low: 0, mush: 0, bush: 0.25, rock: 0.5 }, air: 'none', airColor: 0xffffff, hi: ['rgba(255,250,226,0.35)', 'rgba(255,255,255,0.22)'],
    floor: { ripple: '#cfae70', specks: [['#ffffff', '#ffd2c4', '#c9a878'], 700, 0.045], drift: '#fff6da' }, bits: [['shell', 0.2, 0.34, 34], ['starfish', 0.3, 0.55, 26], ['crab', 0.45, 0.6, 9]], big: ['light', 'boat'], sets: ['parasol', 'castle', 'palms', 'surf', 'parasol2', 'crabs'], rim: [['palm', 4.6, 6.2, 26], ['rockarch', 5, 7, 2]], sea: true },
  forest: { sky: ['#8fcdfb', '#e4f4ff'], hemi: 0xf2fff2, low: 0xb0d8a0, hemiK: 1.95, sun: 0xfff6dc, sunK: 2.1, haze: 0xb8f0b0, plants: { mush: 2, low: 1.6 }, air: 'leaf', airColor: 0xa8d870,
    floor: { tuft: ['#579a50', '#a8dc88'], specks: [['#d8f0a0', '#6da85c', '#f4ffd0'], 1100, 0.06], drift: '#b4e08c' }, bits: [['glowshroom', 0.35, 0.7, 14]], big: ['shrine', 'bluehouse'], sets: ['wayside', 'mosslog', 'shrooms', 'rune', 'campfire', 'rocks'] },
  sakura: { sky: ['#a8d4fb', '#fdeef6'], hemi: 0xfff4fa, low: 0xd8e6b8, hemiK: 2.05, sun: 0xfff0ea, sunK: 2.15, haze: 0xffb4d2, leaf: [0xffa9cb, 0.94], plants: { flower: 1.4, mush: 0, bush: 0.5, low: 0.3 }, air: 'petal', airColor: 0xffc0da,
    floor: { tuft: ['#8cc878', '#dcf4b4'], specks: [['#ffc4dc', '#ffe2ee', '#ff9fc6'], 3200, 0.075], pond: ['#a9a294', '#7cc8dc', '#c8f0f4'] }, bits: [['lavender', 0.5, 0.8, 14]], big: ['jhouse', 'gate'], sets: ['bench', 'bridge', 'lanterns', 'maneki', 'sakuras', 'toros'] },
  rocky: { sky: ['#7fc4f5', '#fff0d2'], hemi: 0xf6fbff, low: 0xe0d0a0, hemiK: 2, sun: 0xfff4e4, sunK: 2.2, haze: 0xffcf9c, air: 'dust', airColor: 0xfff0c8, hi: ['rgba(255,246,214,0.30)', 'rgba(255,238,190,0.22)'],
    floor: { tuft: ['#b0a45c', '#e6dc98'], drift: '#c0a878' }, bits: [['mesa', 0.7, 1.5, 12], ['crystal', 0.4, 0.8, 12]], big: ['arch', 'columns'], sets: ['crystals', 'cart', 'ruins', 'mesas', 'rune', 'campfire'] },
  desert: { sky: ['#64b8f0', '#ffeec8'], hemi: 0xfffaf0, low: 0xf0d8a0, hemiK: 2, sun: 0xfff0d0, sunK: 2.35, haze: 0xffc880, grass: [0xd8c070, 0.6], plants: { flower: 0, grass: 0.25, low: 0, mush: 0, bush: 0, rock: 0.5 }, air: 'dust', airColor: 0xfff2cc, hi: ['rgba(255,244,206,0.35)', 'rgba(255,232,180,0.25)'],
    floor: { ripple: '#cc9850', drift: '#fff0c4', specks: [['#c89a58', '#fff4d4'], 400, 0.04], pond: ['#d8b870', '#58c4c8', '#b8f0e4'] }, bits: [['cactus', 0.8, 1.5, 12], ['jar', 0.45, 0.7, 7], ['mesa', 0.7, 1.4, 12]], big: ['sphinx', 'arch'], sets: ['cacti', 'bones', 'obelisks', 'caravan', 'oasis', 'mesas'], rim: [['mesa', 6, 9, 14], ['cactus', 3, 4.4, 12]] },
  dusk: { sky: ['#ffb79a', '#ffe9cc'], hemi: 0xffe0c8, low: 0xe0d0a0, hemiK: 2, sun: 0xffe0cc, sunK: 2.2, haze: 0xffa070, leaf: [0xf0a848, 0.55], air: 'leaf', airColor: 0xffa850,
    floor: { tuft: ['#b0b058', '#f0ec9c'], specks: [['#ffb060', '#ff8a5a', '#ffe09a'], 1300, 0.07] }, bits: [['pumpkin', 0.5, 0.9, 12]], big: ['mill', 'cottage'], sets: ['hay', 'pumpkins', 'sign', 'fence', 'cart', 'picnic'] },
  night: { sky: ['#4a58ac', '#b0b2ec'], hemi: 0xd0d4ff, low: 0xb0bce4, hemiK: 2.05, sun: 0xe0e4ff, sunK: 1.7, haze: 0x9a8cff, leaf: [0x7088e0, 0.7], grass: [0x74b8d8, 0.6, 0.06], flower: [0xffb8ff, 0.35, 0.55], plants: { flower: 2.4, mush: 1, bush: 0.6 }, air: 'fire', airColor: 0xfff29a, hi: ['rgba(190,214,255,0.20)', 'rgba(214,190,255,0.20)'],
    floor: { tuft: ['#4f86ac', '#a8dcf0'], specks: [['#c8f4ff', '#ffc8ff', '#fff6b0'], 1500, 0.05], pond: ['#5870a8', '#4a78d0', '#a8d0ff'] }, bits: [['lavender', 0.55, 0.95, 60], ['glowshroom', 0.4, 0.9, 26]], big: ['gazebo', 'glowgrove'], sets: ['lamps', 'glow', 'lotus', 'lavender', 'crystals', 'glow2'] },
  pine: { sky: ['#86b6e6', '#e8f2fb'], hemi: 0xeef4ff, low: 0xb8d8c0, hemiK: 2, sun: 0xfff4e4, sunK: 2.1, haze: 0xa8c8ff, plants: { low: 1.6, mush: 1.5 }, air: 'none', airColor: 0xffffff,
    floor: { tuft: ['#6fa884', '#c0e4c4'], specks: [['#b88a58', '#e0f0d8'], 700, 0.05] }, bits: [['glowshroom', 0.3, 0.6, 8]], big: ['bluehouse', 'camp'], sets: ['campfire', 'logs', 'mosslog', 'sign', 'wayside', 'rune'] },
  snow: { sky: ['#8cc0ee', '#f2f9ff'], hemi: 0xf2f8ff, low: 0xd0e0f4, hemiK: 2.05, sun: 0xfff6ec, sunK: 1.9, haze: 0xb4dcff, grass: [0xd4e8f4, 0.75], snow: 1, plants: { flower: 0, grass: 0.35, low: 0, mush: 0, bush: 0.8 }, air: 'snow', airColor: 0xffffff, hi: ['rgba(255,255,255,0.45)', 'rgba(206,226,250,0.30)'],
    floor: { drift: '#ffffff', specks: [['#ffffff', '#c0dcff'], 1200, 0.04], pond: ['#ffffff', '#a8dcf4', '#e4f8ff'] }, bits: [['icespire', 0.5, 0.9, 12], ['snowtree', 0.9, 1.8, 14]], big: ['cabin', 'igloo'], sets: ['snowmen', 'ice', 'xmas', 'sled', 'icepond', 'firs'] },
};

/** A model in a set: name, x, z, turn in degrees, size in metres (longest side), radius that cannot be walked through. +z looks at the middle of the field. */
type Piece = [string, number, number, number, number, number?];
const near = (n: string, s: number, k: number, r: number, c = 0): Piece[] => Array.from({ length: k }, (_, i) => { const a = i * 2.4 + 0.6, d = r * Math.sqrt((i + 0.6) / k); return [n, Math.cos(a) * d, Math.sin(a) * d * 0.8, i * 97, s * (0.75 + ((i * 37) % 10) / 20), c]; });
const SETS: Record<string, Piece[]> = {
  // ---- country
  mill: [['windmill', 0, 0, 0, 8.5, 1.9], ['fence', 3.6, 1.6, 0, 2.2, 0.9], ['hay', -3.2, 1.8, 30, 1.7, 0.9], ['barrel', -1.9, 2.2, 0, 0.95, 0.45]],
  cottage: [['cottage', 0, 0, 0, 5.6, 2.3], ['barrel', 2.5, 1.8, 0, 0.95, 0.45], ['fence', -3.8, 1.8, 10, 2.2, 0.9], ['crates', 3.4, 1.2, 20, 1.3, 0.7]],
  well: [['well', 0, 0, 20, 2.7, 0.95], ['barrel', 1.5, 0.5, 0, 0.9, 0.45], ['crates', -1.7, 0.2, 40, 1.2, 0.6]],
  cart: [['cart', 0, 0, 40, 3, 1.1], ['hay', 1.9, 0.6, 15, 1.4, 0.75], ['crates', -1.8, 0.7, -20, 1.2, 0.6]],
  sunflowers: [...near('sunflower', 1.9, 9, 2.1), ['fence', 0, 2.1, 0, 2.2, 0.8]],
  fence: [['fence', -2.1, 0, 4, 2.2, 0.9], ['fence', 0, 0.1, -3, 2.2, 0.9], ['fence', 2.1, 0, 6, 2.2, 0.9], ['sign', 3.6, 0.5, -20, 1.8, 0.35], ['barrel', -3.5, 0.3, 0, 0.9, 0.4]],
  picnic: [['bench', 0, 0, 180, 2, 0.8], ['hay', 2, 0.2, 60, 1.3, 0.7], ['sunflower', -1.7, -0.2, 0, 1.8]],
  hay: [['hay', 0, 0, 10, 2, 1], ['hay', 1.8, 0.5, 70, 1.6, 0.8], ['hay', -1.5, 0.8, 130, 1.4, 0.7], ['cart', -0.4, -1.9, 100, 2.8, 1]],
  pumpkins: [['pumpkin', 0, 0, 0, 1.9, 0.9], ['pumpkin', 1.6, 0.7, 120, 1.3, 0.6], ['pumpkin', -1.5, 0.9, 220, 1.1, 0.5], ['fence', 0, -1.4, 0, 2.2, 0.9]],
  sign: [['sign', 0, 0, 0, 2, 0.35], ['crates', 1.3, -0.3, 30, 1.2, 0.6], ['barrel', -1.1, 0, 0, 0.9, 0.45]],
  // ---- woods
  shrine: [['torii', 0, 0, 0, 4.8], ['toro', -2.8, 1.2, 0, 1.6, 0.4], ['toro', 2.8, 1.2, 0, 1.6, 0.4], ['runestone', 0, -2.4, 0, 2.8, 0.8]],
  bluehouse: [['bluehouse', 0, 0, 0, 6.2, 2.5], ['logs', 3.6, 1.4, 20, 1.8, 0.8], ['barrel', -3.1, 1.7, 0, 0.95, 0.45]],
  wayside: [['toro', 0, 0, 0, 2.2, 0.5], ['bench', 1.8, 0.3, 10, 1.8, 0.8], ['glowshroom', -1.5, 0.5, 0, 0.9]],
  mosslog: [['mosslog', 0, 0, 25, 3.2, 1.1], ['glowshroom', 1.7, 0.7, 40, 0.8], ['logs', -2.2, -0.4, 80, 1.5, 0.7]],
  shrooms: [['glowshroom', 0, 0, 0, 1.9, 0.6], ['glowshroom', 1.6, 0.6, 90, 1.3, 0.4], ['glowshroom', -1.4, 0.8, 200, 1, 0.3]],
  rune: [['runestone', 0, 0, 0, 2.8, 0.7], ['crystal', 1.4, 0.5, 40, 1.1, 0.4], ['crystal', -1.3, 0.6, 160, 0.8, 0.3]],
  campfire: [['fire', 0, 0, 0, 1.5, 0.6], ['logs', 2, -0.3, 70, 1.6, 0.8], ['bench', -2, 0, 100, 1.8, 0.8]],
  camp: [['tent', 0, 0, 0, 4, 1.7], ['fire', 0.4, 3, 0, 1.4, 0.6], ['logs', 2.9, 1.2, 30, 1.7, 0.8], ['crates', -2.8, 0.8, -20, 1.3, 0.7]],
  logs: [['logs', 0, 0, 0, 2.3, 1], ['barrel', 1.8, 0.4, 0, 0.9, 0.45], ['sled', -2, 0.6, 50, 1.7, 0.6]],
  // ---- stone and sand
  arch: [['rockarch', 0, 0, 0, 9.5], ['mesa', -5.2, 0.4, 20, 2.6, 1.2], ['crystal', 4.8, 1, 0, 1.2, 0.5]],
  columns: [['column', -2.2, 0, 0, 3.4, 0.7], ['column', 0, -0.7, 30, 4.2, 0.8], ['column', 2.4, 0.1, 70, 2.6, 0.6], ['jar', 1.2, 1.4, 0, 0.9, 0.35], ['runestone', -4.2, 0.6, 10, 2.2, 0.6]],
  ruins: [['column', 0, 0, 0, 2.8, 0.6], ['column', 1.7, 0.5, 40, 1.9, 0.5], ['jar', -1.2, 0.6, 0, 0.9, 0.35], ['jar', -1.8, 0, 90, 0.7, 0.3]],
  crystals: [['crystal', 0, 0, 0, 2.6, 0.9], ['crystal', 1.5, 0.6, 100, 1.5, 0.5], ['crystal', -1.4, 0.7, 230, 1.2, 0.4]],
  mesas: [['mesa', 0, 0, 0, 4.2, 1.5], ['jar', 2.4, 1.2, 0, 0.8, 0.3]],
  sphinx: [['sphinx', 0, 0, 0, 5.4, 1.9], ['obelisk', -4, 0.6, 0, 4.6, 0.9], ['obelisk', 4, 0.6, 0, 4.6, 0.9], ['jar', 2.4, 2.4, 0, 0.9, 0.35]],
  cacti: [['cactus', 0, 0, 0, 3.4, 0.6], ['mesa', -2.6, 0.2, 40, 2, 0.9], ['jar', 1.9, 0.9, 0, 0.8, 0.3]],
  bones: [['ribs', 0, 0, 90, 4.2, 1.2], ['cactus', 2.9, 0.2, 40, 2.2, 0.4]],
  obelisks: [['obelisk', 0, 0, 0, 3.8, 0.8], ['jar', 1.4, 0.7, 0, 1, 0.35], ['column', -1.9, 0.2, 30, 2, 0.6]],
  caravan: [['tent', 0, 0, 0, 3.4, 1.5], ['crates', 2.3, 0.7, 20, 1.4, 0.7], ['jar', -2, 1, 0, 1, 0.35], ['barrel', -2.6, 0.3, 0, 0.9, 0.45]],
  oasis: [['palm', -2.4, -0.8, 0, 4.4, 0.4], ['palm', 2.5, -0.4, 130, 3.6, 0.4], ['palm', 0.6, -2.3, 250, 5, 0.4], ['jar', 2.9, 1.2, 0, 0.8, 0.3]],
  // ---- sea
  light: [['lighthouse', 0, 0, 0, 10, 2.2], ['barrel', 2.9, 1.6, 0, 0.95, 0.45], ['crates', -2.8, 1.8, 30, 1.4, 0.7]],
  boat: [['boat', 0, 0, 60, 4, 1.2], ['palm', -3.2, -0.8, 0, 5.4, 0.4], ['crates', 2.6, 0.6, 20, 1.3, 0.7]],
  parasol: [['parasol', 0, 0, 0, 3, 1.1], ['crab', 2.2, 1, 40, 0.7], ['starfish', -1.9, 1.3, 0, 0.55]],
  parasol2: [['parasol', 0, 0, 25, 3, 1.1], ['sandcastle', 2.6, 0.7, 0, 1.3, 0.6], ['shell', -1.9, 1, 60, 0.5]],
  castle: [['sandcastle', 0, 0, 0, 2.4, 1], ['shell', 1.7, 0.8, 0, 0.55], ['starfish', -1.5, 1, 40, 0.6], ['crab', 1.2, 1.7, 200, 0.6]],
  palms: [['palm', 0, 0, 0, 5.2, 0.4], ['palm', 1.7, -0.9, 140, 4.2, 0.4], ['boat', -2.4, 0.8, 100, 3, 0.9]],
  surf: [['surf', 0, 0, 0, 3, 0.7], ['palm', -2, -0.6, 60, 4.6, 0.4], ['shell', 1.8, 1, 20, 0.5]],
  crabs: [...near('crab', 0.7, 3, 1.4), ['shell', 1.8, 0.4, 0, 0.8], ['starfish', -1.7, 0.6, 20, 0.7]],
  // ---- spring village
  jhouse: [['jhouse', 0, 0, 0, 7.4, 2.9], ['toro', -4.2, 2, 0, 1.6, 0.4], ['toro', 4.2, 2, 0, 1.6, 0.4], ['maneki', 2.7, 2.9, -20, 1.1, 0.4]],
  gate: [['torii', 0, 0, 0, 5.8], ['toro', -3.4, 0.9, 0, 1.7, 0.4], ['toro', 3.4, 0.9, 0, 1.7, 0.4], ['sakura', -5.4, -1, 0, 4.6, 0.4], ['sakura', 5.4, -1, 140, 4.6, 0.4]],
  bench: [['sakura', 0.4, -1.4, 0, 4.4, 0.4], ['bench', 0, 0.6, 0, 1.9, 0.8], ['chochin', 1.7, 0.4, 0, 0.8]],
  bridge: [['bridge', 0, 0, 90, 4.4], ['toro', 2.6, 1.6, 0, 1.4, 0.4], ['lotus', -1.2, 1.7, 0, 1.6], ['lotus', 1, -1.7, 90, 1.4]],
  lanterns: [['toro', 0, 0, 0, 1.8, 0.45], ['toro', 1.8, 0.4, 30, 1.4, 0.4], ['maneki', -1.5, 0.5, 15, 1.2, 0.45]],
  toros: [['torii', 0, 0, 0, 3.4], ['toro', -2, 0.5, 0, 1.4, 0.4], ['toro', 2, 0.5, 0, 1.4, 0.4]],
  maneki: [['maneki', 0, 0, 0, 1.9, 0.7], ['toro', 1.7, 0, 0, 1.5, 0.4], ['toro', -1.7, 0, 0, 1.5, 0.4]],
  sakuras: [['sakura', 0, 0, 0, 5, 0.45], ['sakura', 2.3, 0.6, 120, 3.8, 0.4], ['bench', -1.9, 0.9, 20, 1.8, 0.8]],
  // ---- night garden
  gazebo: [['gazebo', 0, 0, 0, 6, 2], ['streetlamp', -3.2, 1.6, 0, 3, 0.35], ['streetlamp', 3.2, 1.6, 0, 3, 0.35], ['lavender', -2, 2.8, 0, 1], ['lavender', 2, 2.8, 50, 1]],
  glowgrove: [['glowshroom', 0, 0, 0, 4.4, 1.2], ['glowshroom', 2.9, 0.7, 80, 2.8, 0.7], ['glowshroom', -2.6, 0.9, 190, 2.2, 0.6], ['crystal', 4.6, 0.8, 0, 1.6, 0.5]],
  lamps: [['streetlamp', 0, 0, 0, 3, 0.35], ['bench', 1.5, 0.3, 0, 1.9, 0.8], ...near('lavender', 0.9, 4, 1.6)],
  glow: [['glowshroom', 0, 0, 0, 2.2, 0.6], ['glowshroom', 1.5, 0.7, 100, 1.4, 0.4], ...near('lavender', 0.8, 5, 2)],
  glow2: [['crystal', 0, 0, 0, 1.8, 0.6], ['glowshroom', 1.5, 0.4, 100, 1.5, 0.4], ['streetlamp', -1.8, 0, 0, 2.8, 0.35]],
  lotus: [['lotus', 0, 0, 0, 2.4], ['lotus', 1.5, 0.9, 80, 1.7], ['glowshroom', -2.7, -0.7, 0, 1.3, 0.4]],
  lavender: [...near('lavender', 1, 14, 2.6)],
  // ---- snow
  cabin: [['cabin', 0, 0, 90, 6.4, 2.4], ['snowman', 3.6, 1.8, -20, 1.8, 0.5], ['logs', -3.6, 1.4, 10, 1.8, 0.8], ['snowtree', -5, -0.8, 0, 5, 0.5], ['snowtree', 5.2, -1, 0, 4.4, 0.5]],
  igloo: [['igloo', 0, 0, 0, 5.6, 2.1], ['icespire', 3.8, 0.2, 0, 2.4, 0.6], ['snowman', -3.4, 1.4, 20, 1.7, 0.5], ['sled', 2.6, 2.4, 60, 1.7, 0.6]],
  snowmen: [['snowman', 0, 0, 0, 2.1, 0.6], ['snowman', 1.5, 0.4, -20, 1.5, 0.45], ['snowman', -1.3, 0.5, 20, 1.1, 0.35]],
  ice: [['icespire', 0, 0, 0, 3.2, 0.8], ['icespire', 1.6, 0.5, 90, 1.9, 0.5], ['icespire', -1.4, 0.7, 200, 1.4, 0.4]],
  xmas: [['snowtree', 0, 0, 0, 4.6, 0.5], ['gifts', 1.4, 0.8, 20, 1.3, 0.6], ['gifts', -1.3, 0.9, 130, 1, 0.5]],
  sled: [['sled', 0, 0, 40, 2, 0.8], ['gifts', -0.2, 1.5, 0, 0.9, 0.4], ['logs', 2.2, 0, 80, 1.7, 0.8]],
  icepond: [['icespire', -2.6, -0.8, 0, 1.8, 0.5], ['snowman', 2.7, 0.2, -30, 1.5, 0.45]],
  firs: [['snowtree', 0, 0, 0, 4.4, 0.5], ['snowtree', 1.9, 0.5, 0, 3.2, 0.45], ['snowtree', -1.7, 0.6, 0, 2.4, 0.4]],
  rocks: [['mosslog', 0, 0, 0, 2.6, 0.9], ['sign', 1.9, 0.3, -10, 1.8, 0.35]],
};
const POND = new Set(['bridge', 'lotus', 'icepond', 'oasis']);
/** Lights on some of them: colour, height and spread as a share of the size. */
const LIGHT: Record<string, [number, number, number]> = { glowshroom: [0x5fe8ff, 0.6, 1.7], streetlamp: [0xffc860, 0.72, 0.9], fire: [0xff9a3a, 0.35, 1.8], toro: [0xffc070, 0.62, 0.9], crystal: [0xb880ff, 0.5, 1.2], chochin: [0xffa060, 0.5, 1.6], runestone: [0x9a8cff, 0.5, 0.8], lotus: [0xff9af0, 0.2, 0.8] };

// ------------------------------------------------------------ models
interface Part { geo: THREE.BufferGeometry; mat: THREE.MeshLambertMaterial }
const parts = new Map<string, Part[]>(), coming = new Map<string, Promise<void>>();
type Patch = (m: THREE.Material, kind: string, amp: number, fade: boolean) => void;
let patch: Patch = () => {};
export const setPatch = (f: Patch) => { patch = f; };
/** One unit long, standing on the ground; everything without a picture is joined into one mesh with colours per corner. */
function load(name: string, prio: number) {
  let p = coming.get(name); if (p) return p;
  p = loadScene(name, prio).then((root) => {
    root.updateMatrixWorld(true); const flat: THREE.BufferGeometry[] = [], out: Part[] = []; let y = 0;
    root.traverse((o: any) => {
      if (!o.isMesh) return; const g = (o.geometry as THREE.BufferGeometry).clone().applyMatrix4(o.matrixWorld), m = o.material as THREE.MeshStandardMaterial; g.computeBoundingBox(); y = Math.min(y, g.boundingBox!.min.y);
      if (m.map) { const l = new THREE.MeshLambertMaterial({ map: m.map, color: new THREE.Color(1.16, 1.16, 1.16), alphaTest: m.alphaTest || (m.transparent ? 0.5 : 0), side: THREE.DoubleSide }); out.push({ geo: g, mat: l }); return; }
      const f = g.index ? g.toNonIndexed() : g, n = f.attributes.position.count, c = new Float32Array(n * 3), old = m.vertexColors ? f.attributes.color : null; const k = m.color.clone().lerp(new THREE.Color(1, 1, 1), 0.08).multiplyScalar(1.1);
      for (let i = 0; i < n; i++) { c[i * 3] = k.r * (old ? old.getX(i) : 1); c[i * 3 + 1] = k.g * (old ? old.getY(i) : 1); c[i * 3 + 2] = k.b * (old ? old.getZ(i) : 1); }
      const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(Float32Array.from(f.attributes.position.array), 3)); if (!f.attributes.normal) f.computeVertexNormals(); q.setAttribute('normal', new THREE.Float32BufferAttribute(Float32Array.from(f.attributes.normal.array), 3)); q.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); flat.push(q);
    });
    if (flat.length) out.push({ geo: mergeGeometries(flat)!, mat: new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }) });
    for (const q of out) { q.geo.translate(0, -y, 0); patch(q.mat, 'prop', /palm|sakura|sunflower|lavender/.test(name) ? 0.03 : 0, /mill|cottage|house|light|palm|sakura|snowtree|torii|gazebo|arch|lamp|cabin|mesa|obelisk|column|sphinx|cactus/.test(name)); }
    parts.set(name, out);
  });
  coming.set(name, p); p.catch(() => coming.delete(name)); return p;
}

// ------------------------------------------------------------ a stage's arrangement
interface Plan { put: { n: string; x: number; z: number; ry: number; s: number; r: number }[]; ponds: [number, number, number][] }
const TAU = Math.PI * 2;
const rng = (seed: number) => { let s = (seed * 7919 + 131) % 2147483647 || 1; return () => ((s = (s * 48271) % 2147483647) / 2147483647); };
function planOf(L: Look, F: number, seed: number): Plan {
  const rnd = rng(seed), P: Plan = { put: [], ponds: [] };
  const place = (set: string, a: number, r: number) => {
    const cx = Math.cos(a) * r, cz = Math.sin(a) * r, ry = Math.atan2(-cx, -cz), c = Math.cos(ry), s = Math.sin(ry);
    for (const [n, x, z, d, size, rad = 0] of SETS[set] ?? []) P.put.push({ n, x: cx + x * c + z * s, z: cz - x * s + z * c, ry: ry + d * Math.PI / 180, s: size, r: rad });
    if (POND.has(set) && L.floor.pond) P.ponds.push([cx, cz, 2.6 + rnd() * 0.8]);
    return [cx, cz] as [number, number];
  };
  // the big one stands behind the field where she looks first, the other one somewhere at the side
  const flip = seed % 2, top = -Math.PI / 2 + (rnd() - 0.5) * 0.5; place(L.big[flip], L.sea ? top + 0.55 : top, F + (L.sea ? 0 : 1.4)); if (L.big[1 - flip] && rnd() < 0.8) place(L.big[1 - flip], L.sea ? Math.PI * (rnd() < 0.5 ? 0.08 : 0.92) : Math.PI * (rnd() < 0.5 ? 0.02 : 0.98) + (rnd() - 0.5) * 0.5, F + 1.4);
  // then the small sets all over the field, starting with another one on every stage; the middle stays open for the boss
  const n = 13, off = rnd() * TAU, spots: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const r = 8.2 + (F - 11.2) * Math.sqrt((i + 0.4) / n) + (rnd() - 0.5) * 1.2; let a = off + i * 2.39996 + (rnd() - 0.5) * 0.3;
    if (Math.abs(Math.atan2(Math.sin(a - Math.PI / 2), Math.cos(a - Math.PI / 2))) < 0.3) a += 0.5; // the hero comes in here
    if (L.sea && Math.sin(a) * r < -F * 0.5) a = -a; const x = Math.cos(a) * r, z = Math.sin(a) * r; if (spots.some((q) => Math.hypot(q[0] - x, q[1] - z) < 5.4)) continue;
    spots.push(place(L.sets[(i + seed) % L.sets.length], a, r));
  }
  for (const [name, lo, hi, k] of L.bits ?? []) for (let i = 0; i < k; i++) { const a = rnd() * TAU, d = Math.sqrt(rnd()) * (F + 2), x = Math.cos(a) * d, z = Math.sin(a) * d; if ((L.sea && z < -F * 0.64) || P.put.some((q) => q.r && Math.hypot(q.x - x, q.z - z) < q.r + 0.5)) continue; P.put.push({ n: name, x, z, ry: rnd() * TAU, s: lo + rnd() * (hi - lo), r: 0 }); }
  for (const [name, lo, hi, k] of L.rim ?? []) for (let i = 0; i < k; i++) { const a = (i + rnd() * 0.8) / k * TAU, r = F + 3 + rnd() * 7; if (L.sea && Math.sin(a) < -0.35) continue; if (P.put.some((q) => Math.hypot(q.x - Math.cos(a) * r, q.z - Math.sin(a) * r) < 3.4)) continue; P.put.push({ n: name, x: Math.cos(a) * r, z: Math.sin(a) * r, ry: rnd() * TAU, s: lo + rnd() * (hi - lo), r: 0 }); }
  return P;
}

// ------------------------------------------------------------ the painted floor
export const FLOOR_SIZE = 68;
/** Painted once per stage over the tiled ground: transparent where nothing is drawn. */
function paintFloor(c: HTMLCanvasElement, L: Look, P: Plan, F: number, seed: number) {
  const g = c.getContext('2d')!, S = c.width, k = S / FLOOR_SIZE, rnd = rng(seed + 77), fl = L.floor; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, S, S); g.setTransform(k, 0, 0, k, S / 2, S / 2); g.lineCap = g.lineJoin = 'round';
  const at = (r = F + 7) => { const a = rnd() * TAU, d = Math.sqrt(rnd()) * r; return [Math.cos(a) * d, Math.sin(a) * d]; };
  const blob = (x: number, z: number, r: number, col: string, al: number, n = 9, j = 0.22) => { g.globalAlpha = al; g.fillStyle = col; const q = Array.from({ length: n }, (_, i) => { const a = i / n * TAU, d = r * (1 - j + rnd() * j * 2); return [x + Math.cos(a) * d, z + Math.sin(a) * d * 0.8]; }); g.beginPath(); for (let i = 0; i <= n; i++) { const [x0, y0] = q[i % n], [x1, y1] = q[(i + 1) % n]; if (!i) g.moveTo((x0 + x1) / 2, (y0 + y1) / 2); else g.quadraticCurveTo(x0, y0, (x0 + x1) / 2, (y0 + y1) / 2); } g.fill(); };
  if (fl.drift) for (let i = 0; i < 46; i++) { const [x, z] = at(), r = 0.8 + rnd() * 2.6; blob(x, z, r, fl.drift, 0.34, 11, 0.3); blob(x + r * 0.1, z - r * 0.12, r * 0.66, fl.drift, 0.36, 11, 0.3); }
  if (fl.ripple) { g.strokeStyle = fl.ripple; for (let i = 0; i < 95; i++) { const [x, z] = at(), w = 1.2 + rnd() * 2.8, n = 3 + (rnd() * 3 | 0); for (let q = 0; q < n; q++) { const l = w * (1 - Math.abs(q - (n - 1) / 2) / n), y = z + q * 0.34; g.globalAlpha = 0.6; g.lineWidth = 0.09; g.beginPath(); g.moveTo(x - l, y); g.bezierCurveTo(x - l * 0.4, y - 0.3, x + l * 0.3, y + 0.26, x + l, y - 0.04); g.stroke(); } } }
  if (fl.pond) for (const [x, z, r] of P.ponds) { blob(x, z, r + 0.42, fl.pond[0], 0.9, 12, 0.08); blob(x, z, r, fl.pond[1], 1, 12, 0.07); blob(x + 0.2, z + 0.25, r * 0.78, fl.pond[2], 0.4, 12, 0.08); g.strokeStyle = '#ffffff'; for (let i = 0; i < 9; i++) { const a = rnd() * TAU, d = r * rnd() * 0.7, l = 0.25 + rnd() * 0.5; g.globalAlpha = 0.75; g.lineWidth = 0.06; g.beginPath(); g.moveTo(x + Math.cos(a) * d - l, z + Math.sin(a) * d * 0.75); g.lineTo(x + Math.cos(a) * d + l, z + Math.sin(a) * d * 0.75); g.stroke(); } }
  if (fl.tuft) for (let i = 0; i < 1500; i++) { const [x, z] = at(), h = 0.1 + rnd() * 0.16; g.globalAlpha = 0.7; g.strokeStyle = fl.tuft[i % 3 ? 0 : 1]; g.lineWidth = 0.045; g.beginPath(); for (const d of [-1, 0, 1]) { g.moveTo(x + d * 0.04, z); g.quadraticCurveTo(x + d * 0.07, z - h * 0.6, x + d * 0.14, z - h * (d ? 0.8 : 1.15)); } g.stroke(); }
  if (fl.specks) { const [cols, n, r] = fl.specks, heaps = Array.from({ length: 16 }, () => at(F)); for (const q of P.put) if (/sakura|sunflower|lavender/.test(q.n)) heaps.push([q.x, q.z], [q.x, q.z]); for (let i = 0; i < n; i++) { const [hx, hz] = heaps[(rnd() * heaps.length) | 0], free = rnd() < 0.35, a = rnd() * TAU, d = Math.pow(rnd(), 0.7) * 3.4, [fx, fz] = at(), x = free ? fx : hx + Math.cos(a) * d, z = free ? fz : hz + Math.sin(a) * d; g.globalAlpha = 0.9; g.fillStyle = cols[(rnd() * cols.length) | 0]; g.beginPath(); g.ellipse(x, z, r * (0.7 + rnd() * 0.8), r * (0.45 + rnd() * 0.4), rnd() * 3, 0, TAU); g.fill(); } }
  if (L.sea) { const y = shoreZ(F); for (let i = 0; i < 3; i++) { g.globalAlpha = [0.3, 0.35, 0.4][i]; g.fillStyle = '#c4a56c'; g.beginPath(); g.moveTo(-40, -40); for (let x = -40; x <= 40; x += 0.5) g.lineTo(x, shoreAt(x, y) + [2.1, 1.4, 0.7][i]); g.lineTo(40, -40); g.fill(); } }
  g.globalAlpha = 1;
}
const shoreZ = (F: number) => -F * 0.74;
const shoreAt = (x: number, y: number) => y + Math.sin(x * 0.17) * 1.5 + Math.sin(x * 0.41 + 1.3) * 0.6;

// ------------------------------------------------------------ on the scene
let group: THREE.Group | null = null, sea: THREE.Mesh | null = null, turn = 0, lights: { m: THREE.Sprite; g: THREE.Mesh; s: number; ph: number }[] = [];
export const solids: { x: number; z: number; r: number }[] = [], keepOut: { x: number; z: number; r: number }[] = [];
const seaT = { value: 0 }, canvas = document.createElement('canvas'); export const floorMap = new THREE.CanvasTexture(canvas); floorMap.colorSpace = THREE.SRGBColorSpace; floorMap.anisotropy = 4; canvas.width = canvas.height = 4;
let dotT: THREE.Texture | null = null;
const dot = () => { if (dotT) return dotT; const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d')!, r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.35, 'rgba(255,255,255,.45)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); return dotT = new THREE.CanvasTexture(c); };
const disc = new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2);
/** `all`: into a hall, nothing of it is needed for a while. */
export function clearScenery(all = false) {
  if (all) { here = []; setTimeout(() => { if (!here.length) only([]); }); canvas.width = canvas.height = 4; floorMap.dispose(); floorMap.needsUpdate = true; }
  turn++; solids.length = keepOut.length = 0; lights = []; sea = null; if (!group) return;
  scene.remove(group); group.traverse((o: any) => { if (o.isInstancedMesh) o.dispose(); else if (o.material) { o.material.dispose(); if (o.geometry !== disc && !o.isSprite) o.geometry.dispose(); } }); group = null;
}
/** The models a stage will show, fetched ahead. What neither it nor the present field uses leaves the memory. */
let here: string[] = [];
export function sceneryNeeds(look: string, F: number, seed: number, prio: number) { const l = [...new Set(planOf(LOOKS[look], F, seed).put.map((p) => p.n))]; only([...here, ...l]); return Promise.all(l.map((n) => load(n, prio))); }
function only(keep: string[]) { for (const [n, l] of parts) if (!keep.includes(n)) { for (const q of l) { q.geo.dispose(); q.mat.map?.dispose(); } parts.delete(n); coming.delete(n); } }
export function buildScenery(look: string, F: number, seed: number, fine: boolean, ready: () => void) {
  clearScenery(); const L = LOOKS[look], P = planOf(L, F, seed), me = turn; canvas.width = canvas.height = fine ? 2048 : 1280; paintFloor(canvas, L, P, F, seed); floorMap.dispose(); floorMap.needsUpdate = true;
  group = new THREE.Group(); scene.add(group);
  for (const p of P.put) { if (p.r) solids.push({ x: p.x, z: p.z, r: p.r }); keepOut.push({ x: p.x, z: p.z, r: Math.max(p.r, p.s * 0.34) + 0.5 }); } for (const [x, z, r] of P.ponds) keepOut.push({ x, z, r: r + 0.4 });
  if (L.sea) { keepOut.push({ x: 0, z: -1e4, r: 1e4 + shoreZ(F) + 3 }); group.add(sea = seaMesh(F)); }
  const by = new Map<string, Plan['put']>(); for (const p of P.put) by.set(p.n, [...(by.get(p.n) ?? []), p]);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  here = [...by.keys()]; for (const [n, list] of by) load(n, 2).then(() => {
    if (me !== turn || !group) return;
    for (const { geo, mat } of parts.get(n)!) { const im = new THREE.InstancedMesh(geo, mat, list.length); list.forEach((p, i) => im.setMatrixAt(i, m.compose(new THREE.Vector3(p.x, 0, p.z), q.setFromAxisAngle(up, p.ry), new THREE.Vector3(p.s, p.s, p.s)))); im.castShadow = im.receiveShadow = true; im.computeBoundingSphere(); group.add(im); }
    const l = LIGHT[n]; if (!l) return; const dark = look === 'night' ? 1 : look === 'dusk' || look === 'forest' ? 0.5 : 0.28;
    for (const p of list) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: dot(), color: l[0], blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.55 * dark, fog: false })); s.position.set(p.x, p.s * l[1], p.z); s.scale.setScalar(p.s * l[2]); s.renderOrder = 3; const g = new THREE.Mesh(disc, new THREE.MeshBasicMaterial({ map: dot(), color: l[0], blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.32 * dark, fog: false })); g.position.set(p.x, 0.04, p.z); g.scale.setScalar(Math.max(1.6, p.s * l[2] * 1.2)); g.renderOrder = 1; group.add(s, g); lights.push({ m: s, g, s: s.scale.x, ph: p.x * 3 }); }
  }).catch((e) => console.warn('scenery', n, e));
  ready();
}
/** The sea: shallow to deep, foam rolling in. */
function seaMesh(F: number) {
  const g = new THREE.PlaneGeometry(320, 170, 1, 1).rotateX(-Math.PI / 2), m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { t: seaT, y0: { value: shoreZ(F) } },
    vertexShader: 'varying vec2 w; void main(){ vec4 p = modelMatrix * vec4(position, 1.0); w = p.xz; gl_Position = projectionMatrix * viewMatrix * p; }',
    fragmentShader: `varying vec2 w; uniform float t, y0;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); } float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
      void main(){ float s = y0 + sin(w.x * 0.17) * 1.5 + sin(w.x * 0.41 + 1.3) * 0.6, sw = sin(t * 0.7 + w.x * 0.06) * 0.7, d = s + sw - w.y; if (d < 0.0) discard;
        vec3 c = mix(vec3(0.62, 0.93, 0.90), vec3(0.26, 0.70, 0.90), smoothstep(0.0, 13.0, d)); c = mix(c, vec3(0.20, 0.52, 0.84), smoothstep(12.0, 34.0, d));
        float k = n(w * vec2(0.9, 1.5) + vec2(t * 0.25, t * 0.4)), k2 = n(w * vec2(0.9, 1.5) * 1.7 - vec2(t * 0.3, -t * 0.2) + 7.0); float net = smoothstep(0.075, 0.03, abs(k - k2)); c = mix(c, vec3(1.0), net * 0.42);
        float e = 0.28 + 0.5 * n(vec2(w.x * 1.4, t * 0.6)); float foam = 1.0 - smoothstep(e, e + 0.06, d); float r = fract(d * 0.13 + t * 0.09); float roll = smoothstep(0.90, 0.95, r) * (1.0 - smoothstep(0.97, 1.0, r)) * step(0.35, n(vec2(w.x * 0.5, floor(d * 0.13 + t * 0.09) * 9.0))) * (1.0 - smoothstep(9.0, 20.0, d)); c = mix(c, vec3(1.0), max(foam, roll * 0.9));
        gl_FragColor = vec4(c, mix(0.72, 1.0, max(foam, smoothstep(0.0, 4.0, d)))); #include <colorspace_fragment>
      }` }));
  m.material.fragmentShader = m.material.fragmentShader.replace('; #include', ';\n#include'); m.position.set(0, 0.03, -F * 0.6 - 83); m.renderOrder = 0; m.frustumCulled = false; return m;
}
export function updateScenery(t: number) { seaT.value = t; for (const l of lights) { const k = 0.93 + 0.07 * Math.sin(t * 3 + l.ph); l.m.scale.setScalar(l.s * k); } void sea; }

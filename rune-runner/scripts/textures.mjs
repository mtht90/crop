import sharp from 'sharp';
const [src, O] = process.argv.slice(2);
const A = `${src}/acg`, K = `${src}/kenney`;
const B = `${src}/bestiary/Bestiary - Dungeon Monsters Kit[Standard]/Textures`;
const R = `${src}/races/Characters - Fantasy Races Kit[Standard]/Textures`;
const w = (i, o, s = 1024, q = 82) => sharp(i).resize(s, s).webp({ quality: q }).toFile(`${O}/${o}`);
// 地面
await w(`${A}/PavingStones131/PavingStones131_1K-JPG_Color.jpg`, 'tex/paving_color.webp');
await w(`${A}/PavingStones131/PavingStones131_1K-JPG_NormalGL.jpg`, 'tex/paving_normal.webp', 1024, 90);
await w(`${A}/PavingStones131/PavingStones131_1K-JPG_Roughness.jpg`, 'tex/paving_rough.webp', 512, 75);
await w(`${A}/Grass004/Grass004_1K-JPG_Color.jpg`, 'tex/grass_color.webp');
await w(`${A}/Grass004/Grass004_1K-JPG_NormalGL.jpg`, 'tex/grass_normal.webp', 1024, 90);
// 空(全天球)
await sharp(`${K}/skyboxes/Skyboxes/skybox-morning.png`).resize(2048, 1024).webp({ quality: 85 }).toFile(`${O}/tex/sky_morning.webp`);
// 色違い
await w(`${B}/T_Puglin_BaseColor_1.png`, 'tex/puglin_green.webp');
await w(`${B}/T_Puglin_BaseColor_2.png`, 'tex/puglin_red.webp');
await w(`${B}/T_Puglin_BaseColor_3.png`, 'tex/puglin_blue.webp');
await w(`${B}/T_Imp_BaseColor_1.png`, 'tex/imp_red.webp');
await w(`${B}/T_Imp_BaseColor_3.png`, 'tex/imp_blue.webp');
await w(`${R}/Variations/T_Orc_Male_BaseColor_2.png`, 'tex/orc_red.webp');
await w(`${R}/Variations/T_Orc_Male_BaseColor_3.png`, 'tex/orc_blue.webp');
// エフェクト: 10枚を 4x3 のアトラス(各256px)に。白い形のアルファだけ使い、色はシェーダーで付ける
const P = `${K}/particle-pack/PNG (Transparent)`;
const names = ['muzzle_02', 'spark_05', 'magic_03', 'flare_01', 'smoke_04', 'circle_05', 'star_06', 'flame_03', 'symbol_02', 'light_01'];
const T = 256, cols = 4, rows = 3;
const tiles = await Promise.all(names.map(n => sharp(`${P}/${n}.png`).resize(T, T).png().toBuffer()));
await sharp({ create: { width: T * cols, height: T * rows, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
  .composite(tiles.map((b, i) => ({ input: b, left: (i % cols) * T, top: Math.floor(i / cols) * T })))
  .webp({ quality: 90, alphaQuality: 90 }).toFile(`${O}/fx/atlas.webp`);
console.log('ok', names.join(','));

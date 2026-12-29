// 使っている素材。画面の「素材とライセンス」にもこのまま出る。行末は元ファイルの名前(scripts/build-models.mjs が読む)
export type Credit = [title: string, author: string, url: string, license: string];
const models: Credit[] = [
  ['Farm plants models (mobile game-ready, lowpoly)', 'lolipop_1707', 'https://sketchfab.com/3d-models/9b59e7cf3bcd4feb80ff0cf5fb780055', 'CC BY 4.0'], // plants.glb
  ['Free Pack - Stylized Grass', 'polyone', 'https://sketchfab.com/3d-models/94d59aa1c7414a4c9fa2ea1646ab1758', 'CC BY 4.0'], // grass.glb
  ['Free Pack - Rewards', 'polyone', 'https://sketchfab.com/3d-models/d9004b8f7b5749efa4f4408d5e85f4c3', 'CC BY 4.0'], // rewards.glb
  ['Free Pack - Stylized Hay Bale', 'polyone', 'https://sketchfab.com/3d-models/036289580a6a467b9705cd9a311747c1', 'CC BY 4.0'], // hay.glb
  ['Free Pack - Prop Farm', 'polyone', 'https://sketchfab.com/3d-models/8d207507aca14d92a0433bde324f9969', 'CC BY 4.0'], // propfarm.glb
  ['Free Pack - Rocks Stylized', 'polyone', 'https://sketchfab.com/3d-models/7c60b4d1b8ab4187965f30c5e0212fc0', 'CC BY 4.0'], // rocks.glb
  ["FREE - SkyBox Anime Sky", "paul_paul_paul", 'https://sketchfab.com/3d-models/56a60c1d1e8b44eabff138374f996d8f', 'CC BY 4.0'], // sky6k.jpg
  ["Handpainted Tree Pack", "rudolfs", 'https://sketchfab.com/3d-models/d246b8b4439d44c6adc854ebc5ffc5ba', 'CC BY 4.0'], // htree.glb
  ["Stylized Bush", "danielpetrov", 'https://sketchfab.com/3d-models/9d9ce79d3ae040619e96d5b22c7de1a6', 'CC BY 4.0'], // bush1.glb
  ["Stylized Flowers and Dandelions", "BotanicalBlackSmith", 'https://sketchfab.com/3d-models/bffdeb9b066c43ac9456d9899e37d509', 'CC BY 4.0'], // flowers.glb
  ["Stylized Fence", "compotchino", 'https://sketchfab.com/3d-models/9d8ce953d9414a07b974af8629dda93a', 'CC BY 4.0'], // fence.glb
  ["Stylized House", "MatthewTheoblad", 'https://sketchfab.com/3d-models/a89396566b6f43f7a1796ff8cf45c1b7', 'CC BY 4.0'], // house.glb
  ["Lowpoly fantasy interior pack, part 1", "slagperch3d", 'https://sketchfab.com/3d-models/f48d7003c612463d8c314f45a40d9fef', 'CC BY 4.0'], // interior1.glb
  ["Stylized Lantern", "RigiT", 'https://sketchfab.com/3d-models/a1d81e3e271d47ee8ab7c9a5625eea47', 'CC BY 4.0'], // lantern.glb
  ["Leaf Blower", "jterry7484", 'https://sketchfab.com/3d-models/237ccd0ea03e466bbef30424dc631d6f', 'CC BY 4.0'], // blower.glb
  ["Milky Way Skybox HDRI panorama", "alexandr.melas", 'https://sketchfab.com/3d-models/b57711d6a450410ca612c4a36f08ce21', 'CC BY 4.0'], // milky.glb
  ["Pitchfork", "drobluda", 'https://sketchfab.com/3d-models/fdb78f4805df4414a4da339015d00c6f', 'CC BY 4.0'], // fork.glb
  ["Stylized Wooden Crate (Box).", "rab8bit", 'https://sketchfab.com/3d-models/1745fd7ace2846bba2b34e31a448049a', 'CC BY 4.0'], // crate.glb
  ["Stylized conveyor belt machine", "shivamyadavrk", 'https://sketchfab.com/3d-models/08938bb836f5461c87d2733a3937279b', 'CC BY 4.0'], // packer.glb
  ["Fists (2025) | First Person Animations", "1Matzh", 'https://sketchfab.com/3d-models/c7e8f959c4094be991b02213d4e66c20', 'CC BY 4.0'], // hands1.glb
  ["Magic Portal", "nickbroad", 'https://sketchfab.com/3d-models/dc447f04768a4bfe8932d976bd2b1677', 'CC BY 4.0'], // portal.glb
  ["Texture pack 2 (Ground)", "rudolfs", 'https://sketchfab.com/3d-models/edc0b8eeb5ce406c92d485e5897f80c1', 'CC BY 4.0'], // ground.glb
];
const sounds: Credit[] = [
  ['grass_rustling.wav', 'laurenmg95', 'https://freesound.org/s/386668/', 'CC BY 4.0'],
  ['Coins 1', 'AceOfSpadesProduc100', 'https://freesound.org/s/341695/', 'CC BY 4.0'],
  ['Pop!.wav', 'kwahmah_02', 'https://freesound.org/s/260614/', 'CC BY 3.0'],
  ['Cloud Poof', 'qubodup', 'https://freesound.org/s/714258/', 'CC BY 4.0'],
  ['Click', 'complex_waveform', 'https://freesound.org/s/213148/', 'CC BY 4.0'],
  ['g_ui_button_hover_1.wav', 'GameDevC', 'https://freesound.org/s/422836/', 'CC BY 4.0'],
  ['level up.wav', 'MakoFox', 'https://freesound.org/s/126422/', 'CC BY 4.0'],
  ['Error buzz (Soft UI SFX Free)', 'heyheytheree', 'https://freesound.org/s/871919/', 'CC BY 4.0'],
  ['Jingle_Achievement_00.wav', 'LittleRobotSoundFactory', 'https://freesound.org/s/270404/', 'CC BY 4.0'],
  ['short wind noise', 'michimuc2', 'https://freesound.org/s/195937/', 'CC BY 4.0'],
  ['Rooster Calling, Close, A.wav', 'InspectorJ', 'https://freesound.org/s/439472/', 'CC BY 4.0'],
  ['leaf blower sound effect', 'Garuda1982', 'https://freesound.org/s/570377/', 'CC BY 4.0'],
  ['massive wooden door shut.aif', 'Tomlija', 'https://freesound.org/s/110104/', 'CC BY 3.0'],
];
const music: Credit[] = [
  ['Rainbows', 'Kevin MacLeod (incompetech.com)', 'https://incompetech.com/', 'CC BY 4.0'],
  ['Evening', 'Kevin MacLeod (incompetech.com)', 'https://incompetech.com/', 'CC BY 4.0'],
  ['Glitter Blast', 'Kevin MacLeod (incompetech.com)', 'https://incompetech.com/', 'CC BY 4.0'],
];
const others: Credit[] = [
  ['アイコン', 'Lorc, Delapouite (game-icons.net)', 'https://game-icons.net/', 'CC BY 3.0'],
  ['Dela Gothic One', 'artakana', 'https://fonts.google.com/specimen/Dela+Gothic+One', 'SIL OFL 1.1'],
  ['Tektur', 'Adam Jagosz', 'https://fonts.google.com/specimen/Tektur', 'SIL OFL 1.1'],
  ['M PLUS Rounded 1c', 'M+ FONTS Project', 'https://fonts.google.com/specimen/M+PLUS+Rounded+1c', 'SIL OFL 1.1'],
  ['Noto Sans JP', 'Google', 'https://fonts.google.com/specimen/Noto+Sans+JP', 'SIL OFL 1.1'],
  ['Goldman', 'Jaikishan Patel', 'https://fonts.google.com/specimen/Goldman', 'SIL OFL 1.1'],
  ['Mochiy Pop One', 'FONTDASU', 'https://fonts.google.com/specimen/Mochiy+Pop+One', 'SIL OFL 1.1'],
  ['Lilita One', 'Juan Montoreano', 'https://fonts.google.com/specimen/Lilita+One', 'SIL OFL 1.1'],
  ['LINE Seed JP', 'LY Corporation, RixFont, Fontworks', 'https://fonts.google.com/specimen/LINE+Seed+JP', 'SIL OFL 1.1'],
  ['Reggae One', 'Fontworks', 'https://fonts.google.com/specimen/Reggae+One', 'SIL OFL 1.1'],
  ['Bungee', 'David Jonathan Ross', 'https://fonts.google.com/specimen/Bungee', 'SIL OFL 1.1'],
  ['Potta One', 'Font Zone 108', 'https://fonts.google.com/specimen/Potta+One', 'SIL OFL 1.1'],
];
export const credits: [string, Credit[]][] = [['3Dモデルと絵', models], ['音楽', music], ['効果音', sounds], ['アイコンと文字', others]];

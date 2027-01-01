// 使っている素材。画面の「素材とライセンス」にもこのまま出る。行末は元ファイルの名前(scripts/build-models.mjs が読む)
import { tr } from './lang';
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
  ["Milky Way Skybox HDRI panorama", "alexandr.melas", 'https://sketchfab.com/3d-models/b57711d6a450410ca612c4a36f08ce21', 'CC BY 4.0'], // milky.glb
  ["Pitchfork", "drobluda", 'https://sketchfab.com/3d-models/fdb78f4805df4414a4da339015d00c6f', 'CC BY 4.0'], // fork.glb
  ["Stylized Wooden Crate (Box).", "rab8bit", 'https://sketchfab.com/3d-models/1745fd7ace2846bba2b34e31a448049a', 'CC BY 4.0'], // crate.glb
  ["Stylized conveyor belt machine", "shivamyadavrk", 'https://sketchfab.com/3d-models/08938bb836f5461c87d2733a3937279b', 'CC BY 4.0'], // packer.glb
  ["Fists (2025) | First Person Animations", "1Matzh", 'https://sketchfab.com/3d-models/c7e8f959c4094be991b02213d4e66c20', 'CC BY 4.0'], // hands1.glb
  ["Magic Portal", "nickbroad", 'https://sketchfab.com/3d-models/dc447f04768a4bfe8932d976bd2b1677', 'CC BY 4.0'], // portal.glb
  ['Gilla - Roller Shutter', 'stripesvr', 'https://sketchfab.com/3d-models/1cc3078aa90b473190d1a15995e3da02', 'CC BY 4.0'], // gilla.glb
  ['Low Poly Stylized Cardboard Box', 'Anggo Ari Wibowo', 'https://sketchfab.com/3d-models/low-poly-stylized-cardboard-box-a1fdc8699c27419a8606fa5507f91b26', 'CC BY 4.0'], // carton.glb
  ['Open box', 'Nata Gabbiano', 'https://sketchfab.com/3d-models/open-box-2e85b6d923fc425889c91ec67c1dc243', 'CC BY 4.0'], // cartonopen.glb
  ['retro cyberpunk robot vacume', 'franklin clodfelter', 'https://sketchfab.com/3d-models/31b5c28177f746c7ba212c61c043bbab', 'CC BY 4.0'], // botB.glb
  ['Robotic Arm', 'SLASH / RENDAR', 'https://sketchfab.com/3d-models/bf82d2c6b8ff4ac183098d51b7cc4896', 'CC BY 4.0'], // armA.glb
  ['Rustic Woven Basket with Handle 3D Model', 'mata', 'https://sketchfab.com/3d-models/d058dd9632b943a68308abf54bcda473', 'CC BY 4.0'], // basket.glb
  ['Lawn Tractor', 'mirrol', 'https://sketchfab.com/3d-models/97ec916314324ed8a828176f3d310f82', 'CC BY 4.0'], // lawntractor.glb
  ['Combine Harvester', 'SidewalkNZ', 'https://sketchfab.com/3d-models/5cc632a2545f4d069dd3d19db2b92129', 'CC BY 4.0'], // comb1.glb
  ['Stylized Medieval Wagon | Free Game-Ready Asset', 'Manalishi', 'https://sketchfab.com/3d-models/3fb1ba57888c4cb3931ef4cd0853fe3a', 'CC BY 4.0'], // wagon.glb
  ['Low Poly Charging Station', 'vadzaecc', 'https://sketchfab.com/3d-models/60c2ed77623149d7b45e1d58b7360cb1', 'CC BY 4.0'], // charger.glb
  ['Wooden Mallet', 'Benaldju', 'https://sketchfab.com/3d-models/f688177a956f4389ad7754e3846c3557', 'CC BY 4.0'], // mallet.glb
  ['Dynamite bundle', 'DJMaesen', 'https://sketchfab.com/3d-models/6d333be39e454b458d48ad86f8a78df4', 'CC BY 4.0'], // bomb.glb
  ['blood decals psx', 'raydev', 'https://sketchfab.com/3d-models/blood-decals-psx-d036a3b7b3d24e2d84b06905f3d301fe', 'CC BY 4.0'], // tex/blood.webp
  ['Earl Pat Tato', 'TooManyDemons', 'https://sketchfab.com/3d-models/21efe4bdd8c0442aa08eaee5776e7df0', 'CC BY 4.0'], // folk.glb
  ['Vacuum Cleaner', 'Rescue3D Assets', 'https://sketchfab.com/3d-models/ff52b849a1c84e7d89a9319977a6cdbc', 'CC BY 4.0'], // vac.glb
  ['Hand-Painted Fish Market Stall', 'duckcracker02', 'https://sketchfab.com/3d-models/cf2ed4d11385403d980fea31a0102093', 'CC BY 4.0'], // 店の屋台
  ['Medieval Market Asset Pack', 'vmatthew', 'https://sketchfab.com/3d-models/006ffc4ac5f34a1782f567b07e6605f2', 'CC BY 4.0'], // 肥料の袋
  ["Texture pack 2 (Ground)", "rudolfs", 'https://sketchfab.com/3d-models/edc0b8eeb5ce406c92d485e5897f80c1', 'CC BY 4.0'], // ground.glb
  ["Good Ol' Well", 'Mik Santos', 'https://sketchfab.com/3d-models/good-ol-well-9eadcb31e4b445c8978e791fcce548fe', 'CC BY 4.0'],
  ["Lawn Sprinkler", 'Simon Laisné', 'https://sketchfab.com/3d-models/lawn-sprinkler-96f8ad5ab8b34243be3c77a424229c9c', 'CC BY 4.0'],
  ["Compost Bin SM SG", 'Pants85', 'https://sketchfab.com/3d-models/compost-bin-sm-sg-daaa0514f23a4ca18e955ea576671ef0', 'CC BY 4.0'],
  ["Lance pour tuyau d'arrosage", 'Antoine', 'https://sketchfab.com/3d-models/lance-pour-tuyau-darrosage-0ed5e0c205df42eb892aa5be8cc73933', 'CC BY 4.0'],
  ["Domestic Hose Unit", 'Glowbox 3D', 'https://sketchfab.com/3d-models/domestic-hose-unit-6f054321e329476d859df23b608dc7f6', 'CC BY 4.0'],
  ["hydraulicpressStation", 'Bharath', 'https://sketchfab.com/3d-models/hydraulicpressstation-60fa8fdc21844122abe535b0d21a4a95', 'CC BY 4.0'],
  ["2000's flip phone, hand painted.", 'caity', 'https://sketchfab.com/3d-models/2000s-flip-phone-hand-painted-effe3dd442ca44379ee1ff4cfc2671ae', 'CC BY 4.0'], // flipphone.glb
];
const sounds: Credit[] = [
  ['Cell phone vibration - short pulses', 'MrAuralization', 'https://freesound.org/s/256159/', 'CC BY 4.0'],
  ['Human Male Opening Cell Phone', 'danehager', 'https://freesound.org/s/235698/', 'CC BY 3.0'],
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
  ['thin metal sliding door close slam', 'kernschall', 'https://freesound.org/s/411107/', 'CC BY 4.0'],
  ['big-gate-close.wav', 'newagesoup', 'https://freesound.org/s/339369/', 'CC BY 4.0'],
  ['open rolling door 150328_0543 MS.wav', 'klankbeeld', 'https://freesound.org/s/315943/', 'CC BY 4.0'],
  ['grass1.wav, grass2.wav, grass3.wav, grass4.wav', 'Snoman', 'https://freesound.org/s/9904/', 'CC BY 4.0'],
  ['BirdSongEaster2002NL.wav', 'HerbertBoland', 'https://freesound.org/s/28312/', 'CC BY 4.0'],
  ['Animals - Crickets (Loop)', 'julius_galla', 'https://freesound.org/s/195617/', 'CC BY 4.0'],
  ['Conveyor belt', 'freemaster2', 'https://freesound.org/s/172350/', 'CC BY 4.0'],
  ['ELECTRIC_MOTOR.aif', 'jacobsteel', 'https://freesound.org/s/336665/', 'CC BY 4.0'],
  ['lawn mower idle', 'moto_harmony', 'https://freesound.org/s/347226/', 'CC BY 4.0'],
  ['Spraying water from a garden hose', 'meisterjaan', 'https://freesound.org/s/323485/', 'CC BY 3.0'],
  ['Picking dandelion (SoundAction 137)', 'alexarje', 'https://freesound.org/s/863115/', 'CC BY 4.0'],
  ['Shovel Grassy Dirt', 'andersmmg', 'https://freesound.org/s/516311/', 'CC BY 4.0'],
  ['Small_Wooden_Crate_Knocked_Over.wav', 'Tdude9000', 'https://freesound.org/s/138308/', 'CC BY 3.0'],
  ['Opening a small cardboard box', 'Aiwha', 'https://freesound.org/s/415488/', 'CC BY 4.0'],
  ['Body_Hit_3.wav', 'twisterman', 'https://freesound.org/s/151567/', 'CC BY 3.0'],
  ['Intense Punch', 'damnsatinist', 'https://freesound.org/s/493916/', 'CC BY 4.0'],
  ['First person face punch 1', 'jorickhoofd', 'https://freesound.org/s/189159/', 'CC BY 4.0'],
  ['punch_face_deep.wav', 'sjturia', 'https://freesound.org/s/370925/', 'CC BY 3.0'],
  ['Smashing head on wall', 'pfranzen', 'https://freesound.org/s/377157/', 'CC BY 4.0'],
  ['Breaking bones.wav', 'ScouseMouseJB', 'https://freesound.org/s/333910/', 'CC BY 4.0'],
  ['Messy Splat 3a', 'FoolBoyMedia', 'https://freesound.org/s/237928/', 'CC BY 4.0'],
  ['OuchPain.flac', 'qubodup', 'https://freesound.org/s/188057/', 'CC BY 3.0'],
  ['ExplosionBombBlastDistantMuffled_LikeCinematicBoom_4_48k32bit.wav', 'zimbot', 'https://freesound.org/s/121371/', 'CC BY 4.0'],
  ['massive wooden door shut.aif', 'Tomlija', 'https://freesound.org/s/110104/', 'CC BY 3.0'],
  ['Watering Can Game Ready', 'KQ92', 'https://sketchfab.com/3d-models/watering-can-game-ready-8a17f1e76b8648fd9ab82f1984fbc8c4', 'CC BY 4.0'], // yard.glb
  ['Stylized Mangrove Greenhouse', 'Bársh', 'https://sketchfab.com/3d-models/stylized-mangrove-greenhouse-4ad533f838f44fa583683ab7939c6aa1', 'CC BY 4.0'], // lab.glb
  ['Wooden Workbench - FREE', 'volvor', 'https://sketchfab.com/3d-models/30c3115341f342718e8245ea0b941348', 'CC BY 4.0'], // lab.glb
  ['Old Microscope', 'Dominik Biały', 'https://sketchfab.com/3d-models/f26b0c6a0a044e099d2d9afa373d7e53', 'CC BY 4.0'], // lab.glb
  ['Victorian Desk Lamp', 'Faheem Yusuf', 'https://sketchfab.com/3d-models/11bcb1c2e9264457814bcfdca6860ad8', 'CC BY 4.0'], // lab.glb
  ['Test Tube Rack', 'Kroko.blend', 'https://sketchfab.com/3d-models/ea40676ae43340a58b4f1cd44d5a1360', 'CC BY 4.0'], // lab.glb
  ['Petri Dish', 'C', 'https://sketchfab.com/3d-models/24d052e572794d7ea67f7e4433cc8a1d', 'CC BY 4.0'], // lab.glb
  ['Reversible Chalkboard', '//[imai]', 'https://sketchfab.com/3d-models/7c2682ee49404e26b65bca26dd29a9c8', 'CC BY 4.0'], // lab.glb
  ['Stylized/Toon Trophy', 'AnymonUsSub', 'https://sketchfab.com/3d-models/stylizedtoon-trophy-565adad7ac89479e92cc2e104406ca4e', 'CC BY 4.0'], // lab.glb
];
const music: Credit[] = [
  ['Rainbows', 'Kevin MacLeod (incompetech.com)', 'https://incompetech.com/', 'CC BY 4.0'],
  ['Evening', 'Kevin MacLeod (incompetech.com)', 'https://incompetech.com/', 'CC BY 4.0'],
  ['Glitter Blast', 'Kevin MacLeod (incompetech.com)', 'https://incompetech.com/', 'CC BY 4.0'],
];
const others: Credit[] = [
  [tr('アイコン'), 'Lorc, Delapouite (game-icons.net)', 'https://game-icons.net/', 'CC BY 3.0'],
  [tr('物理演算 Rapier'), 'Dimforge', 'https://rapier.rs/', 'Apache 2.0'],
  [tr('Lilita One(ロゴ)'), 'Juan Montoreano', 'https://fonts.google.com/specimen/Lilita+One', 'SIL OFL 1.1'],
  ['LINE Seed JP', 'LY Corporation, RixFont, Fontworks', 'https://fonts.google.com/specimen/LINE+Seed+JP', 'SIL OFL 1.1'],
];
export const credits: [string, Credit[]][] = [[tr('3Dモデルと絵'), models], [tr('音楽'), music], [tr('効果音'), sounds], [tr('アイコンと文字'), others]];

# ぷにぷにサバイバー (blob-survivors)

A cute 3D **semi-auto battle** browser game. Normal attacks run automatically; you choose which skills
to bring and when to fire them, or turn AUTO on and let the battle play itself.
Inspired by the genre, but the stages, character names and game rules are original.

```
npm install
npm run dev      # http://localhost:5173
npm run build    # outputs to dist/ (static files; works under any path)
```

## Controls
| | PC | Mobile |
|---|---|---|
| Movement & normal attacks | Automatic (walks to the nearest enemy) | Automatic |
| Skills (signature + 1–4 slots) | Click the buttons or keys 1–5 | Tap the buttons |
| AUTO (skills fire on their own) / ×2 speed | Buttons at the bottom right (A toggles AUTO) | Buttons |
| Pause / settings / credits | Esc / P | ⏸ button |
| Menus | Buttons on the left of the field | Buttons |

## Game overview
- **Battle**: the hero walks to the nearest enemy and attacks on her own. Each skill has a cooldown and an active window (the old weapons, now cast on demand). AUTO fires charged skills whenever enemies are close.
- **Portrait layout** (phones full screen; on PC a centered 9:16 frame): top profile (player name, tap to rename, combat power, gold/stones), stage ribbon with boss gauge, right-side buttons (×2 speed, settings, credits), mission bar, 5 hexagonal skill slots with an auto-skill toggle, and a bottom tab bar (characters / skills / gacha in the center / gear / missions).
- **Signature skill**: every hero has one of their own (`src/game/sigdata.ts` texts and timing, `src/game/sigs.ts` what they do). It is there from the start, changes with the hero and grows at +5, +10 and +15.
- **Skill slots**: four besides that; one is free; the others are bought with stones on the skill screen, each dearer than the last (100 / 300 / 800).
- **Missions**: one at a time, endless (kills, stage clears, character level, gacha pulls, battles fought); tap the bar to claim stones.
- **Main screen = the battle field**: there is no title screen. Menus (characters, skills, gacha, gear) open on top of the field while the fight goes on behind them (softer, without cards or cut-ins on top; only the gacha show holds it, and it catches up afterwards); changes to the party, skills or gear apply on the spot.
- **Auto progress**: clearing a stage shows a reward card and moves on to the next one by itself (stages are numbered 1-1 … 1-10, 2-1 …). A defeat retries the same stage.
- **Stages**: every stage is a closed field with its own scenery (5 themes: flower meadow, forest, rocky wilds, sunset hills, quiet pines). Monsters wander until she comes near. Defeat the quota and the boss appears in the middle; beat it to clear. Each new stage is a different field.
- **Characters (26)**: R ×9, SR ×14, SSR ×3; a new game starts with Haruto (R). Rarity sets base power (R ×1.0 / SR ×1.35 / SSR ×1.8). Within a rarity every character has the same strength; only the look differs.
- **Gacha**: separate character, skill and weapon banners, paid with stones earned in game (first clear +60, x-5 +120, x-10 +300, repeat clear +10; missions 50–150). Rates SSR 1.5% / SR 21% / R 77.5%, the same for every pull. Every duplicate adds +1 (up to +15); beyond that they turn into gold. The screen is a full-bleed key visual of the three SSRs (`public/assets/chars/<id>_k.webp`, rendered from the game's own models and attack motions) with the full list and odds behind 提供割合・一覧. The show (`src/ui/gacha.ts`) opens a treasure chest, then a cut-in presents each new or SSR result: painted sky per rarity, a gold halo and ornaments (`src/ui/cut`).
- **Weapons**: 29 swords, katanas and scythes (`src/game/arms.ts`), owned by the whole account, one in use, shown in the hero's hands; every hero fights with it at close range. Greatswords and scythes (`heavy`) are swung in both hands with slower, harder hits; damage per second is the same as with one-handed ones. The menus list only what you own, by rarity. A weapon gives attack by rarity (R 10% / SR 22% / SSR 45%) and an effect of its own. Every copy adds +1 (at +15: attack ×2, effect ×1.5), further copies turn into gold. They come from the third gacha banner (same price and rates) and seldom from bosses (x-5 10%, x-10 and every tenth expedition floor 30%).
- **While the page is closed** (`src/game/away.ts`): the stages go on for up to twelve hours, one per 100 s, as long as the hero has 75% of the recommended power (what fights in tests need); then she earns gold at a quarter of the rate. A card sums it up on return, also after the page was only out of sight.
- **Growth**: seven stats bought with gold on the 強化 sheet (`src/game/upgrades.ts`: attack, HP, crit rate, crit damage, attack speed, move speed, gold; ×1 / ×10 / MAX, hold to keep buying). They are shared by every character; attack and HP have no cap. Duplicates add +1 each, up to +15: a hero gains 50% in all, a skill 2% damage per step and its inner level (1 → 8). Gear is shared by the whole account: 17 items (`src/game/items.ts`), each with its own effect and no enhancement; every owned item works at once, no slots. They drop from cleared stages.
- **Dodge**: she rolls out of telegraphed boss attacks by herself, with a 6 s cooldown (thin bar under the HP bar). While it recharges she stands her ground, so a good part of the boss attacks land.
- **Small enemies**: seven techniques with ground markings (arrows, fans of orbs, rushes, bombs, bursts, jumps, cone smashes), a few at a time from stage 1-3 on (`src/game/mobs.ts`).
- **Bosses**: 29 attacks with ground markings (`src/game/boss.ts`), a second phase, and stronger looking bosses the further you go. The last stage is 100-10.
- **Kill splats**: every defeated enemy leaves a glossy pink splat that dries up after about 9 s (cosmetic).

### Skills
| Rarity | Skills |
|---|---|
| SSR | Meteor, Luminous Ray, Gravity Hole |
| SR | Orbit Swords, Whirlwind Slash, Ice Shard, Fire Bottle, Wisps, Flash Cut, Ground Impact, Tornado, Thunder Staff, Arcane Orbs |
| R | Magic Missile, Throwing Knife, Light Bow, Tomahawk, Beast Claw, Wave Slash, Healing Light |

## Technical notes
- Three.js 0.180 + @pixiv/three-vrm, Vite, TypeScript. Everything is plain DOM UI with no framework.
- **Characters**: nine VRoid Studio sample avatars and nine avatars by wlily (VRM, CC0) and two Sketchfab characters (CC BY 4.0, converted to VRM), loaded on demand. Portraits and cut-ins are pre-rendered from the same models. Animations are retargeted to the VRoid skeleton ahead of time and baked to JSON (`tools/anim_bake`; the sword arm of the run is posed there so the blade trails behind her); `clipsFor` in `assets.ts` folds them onto avatars with fewer bones.
- **Enemy hordes**: one instanced mesh per type. Monsters are baked to small skeletons with 6–8 clips (`tools/mon_bake`); poses are blended on the CPU and uploaded as one bone texture. Hit flash, freezing and elite glow use instanced attributes. Struct-of-arrays simulation with a uniform grid.
- **Effects**: real flipbooks (Unity VFX image sequences, a CC0 slash sheet, greyscale flame copies for blue/violet fire), jagged multi-segment lightning, and particle textures batched into instanced sprites (billboard, ground and velocity-stretch modes), with instanced decals, physical debris and a fixed pool of 6 point lights (no shader recompiles). Hit-stop, screen shake, slow motion, damage numbers.
- **Splats**: a toroidal 512² grid (0.25 m cells) with a per-cell timestamp, stamped with real splat masks; the ground shader renders it as thick glossy liquid (noisy edges, normals from the thickness gradient, GGX-ish sun glint, fresnel, contact shadow).
- **Look**: clear sky gradient per theme, light FogExp2, UnrealBloom and a colour grade, falling petals. The scattered nature props are chunked instances; trees standing between the camera and the player dissolve with dithering.
- **Icons**: rendered at runtime from the same 3D models, with no extra image assets.
- **Quality settings**: low (no shadows or post-processing, pixel ratio 1) / normal / high (transmission materials, 2048 shadows).
- `?q=0|1|2` forces the quality level. `?fixed` exposes `window.STEP(n)` for fixed-step test runs.

## Directory layout
```
src/core   render, input, audio, save, asset loading
src/fx     effect system (sprites, decals, debris, lights, damage numbers)
src/world  ground, nature and petals
src/game   player, enemies, weapons, bosses, pickups, state, data, director
src/ui     DOM UI and icon generation
public/assets  external assets (converted / optimized)
```

## Power saving
`src/ui/rest.ts`: the leaf button next to the speed switch, or 3 minutes without a touch (Settings: never / 3 / 10), stops the 3D picture and the sound and shows a dark still with the clock, the stage and what was earned. The same fight goes on five times a second in the usual small steps, skills cast by themselves, and a slide leads back. The screen is kept from locking (Screen Wake Lock) while this is on or due. Backdrop: a render of the first hall (KayKit Dungeon Pack, CC0) with a torch that flickers (Flame02 of Unity's VFX Image Sequences, CC0), made by `tools/rest_bg.py`; menu icons: Phosphor Icons 2.1.1 (MIT, `src/ui/ph`).

## Saving
`src/core/save.ts`: everything is kept in the browser (localStorage), written on every purchase or result, every 5 seconds and when the page goes out of sight. The tab opened last owns the save; an older one stops instead of putting old progress back. A copy from the start of the last session steps in when the save cannot be read. Settings → セーブデータ makes a file or a code (`src/core/transfer.ts`) to take the progress to another browser; what comes in is checked field by field.

## Web site
`npm run build:site` writes `dist-site/` (the packed files plus `site/`: icons, manifest, link preview). Render builds it as a static site from this folder on every push to its branch: https://punipuni-survivor.onrender.com

## Credits (all external assets)
See the in-game "クレジット" (Credits) screen for the full list. Main assets:
VRoid Project (VRoid Studio sample models AvatarSample D/E/F/G, D_Darkness, HairSample Female/Male, Sakurada Fumiriya, Sendagaya Shino — CC0 per the OpenGameArt release and each file's embedded license) / Quaternius (UAL, monsters, nature, RPG items, CC0) / Kay Lousberg (KayKit, CC0) / Kenney (Game Icons, CC0) / Gres — Humanoid SoulsLike Animations (OpenGameArt, CC0) / Mesh2Motion (attack, magic and run motions, CC0) / J. W. Bjerk (eleazzaar) — Painterly Spell Icons (skill icons, CC-BY 3.0, www.jwbjerk.com/art) / Ravenmore — Fantasy UI Elements and Fantasy Icon Pack (gear icons, tab bar frame and icons, recoloured and combined, CC-BY 3.0, http://dycha.net) / VFX by vinish.dev (https://vinish.dev/free-vfx), CC BY 4.0 — slash, hit, magic missile, light arrow and lightning sheets (converted to WebP, two frames sets rotated, tinted) /
Unity Technologies (VFX image sequences, CC0) / Kenney (particles, Splat Pack and audio, CC0) / OpenGameArt Slash Effect Collection (CC0) / Poly Haven, ambientCG (CC0) /
OpenGameArt: AnyRPG, OwlishMedia, rubberduck, wobbleboxx, JaggedStone, TinyWorlds, Zane Little Music, cynicmusic (CC0) /
M PLUS Rounded 1c (SIL OFL 1.1).

### Characters by wlily (`public/assets/vrm`)
Kuroha, Leaf, Gabu, Mofi, Buzz, Yura, Piko, Tica and Yomi are the avatars ivuy, i, 0000ik, k, kugt, qketuki, djkst, fica2.0 and akuma from opengameart.org/content/wlilys-characters (wlily / teru64, CC0). Checked 2026-12: the page is CC0, and each .vrm says either CC0 or "everyone, commercial use, modification and redistribution allowed, no credit needed".

### Characters from Sketchfab (`public/assets/vrm`)
All **CC BY 4.0** (license field of the Sketchfab API and the `license.txt` in each download, checked 2026-12). Page = sketchfab.com/3d-models/... Turned into VRM by `tools/gltf2vrm.py` (T-pose, helper joints merged, MToon materials, spring bones); names and weapons are this game's.

| Files | Page | Author |
|---|---|---|
| riri | taila-original-work-8ae231b61fc34827be30e2a1edc5b811 | Partaevil |
| ren | free-spiky-haired-anime-swordsman-rigged-c2e816e211614443896cb9142fc7a58e | NiloJoe |
| miya | sickle-cat-girl-fe59f3d7008f448aad285fa50e329025 | xunbile |
| meri | untitled2-366f894b7fca458a833c7c984cd4c6f1 | Teru64 |
| roro | vrc1-9795db751ed843ce8277210c58bf9a86 | 21121481 |
| seres | diana-the-female-knight-vol2-a71531292a9f4c41bacda65c740de274 | outcast945 |
| jin | animated-stylized-character-rogue-warrior-e49c999cc7ce4668a7fdeff328ad0b93 | Karthik Naidu |
| pote | cyborg-cowboy-potato-animated-809f9c1ff06143a2a53fc55b4c7980ef | Jungle Jim |

### Skill screen frames (`src/ui/skill`)
Gold frame and gems from the Ruby & Gold UI Pack by JellyCat (opengameart.org/content/ruby-gold-ui-pack, **CC0**); the silver frame and the blue and purple gems are recoloured.

### Presents and news (`src/game/mail.ts`)
Both lists are in that file; new entries go on top. `gift.webp`: render of sketchfab.com/3d-models/gift-box-eb72144b83bf43d98ec1d4fcd979660a by Elias, CC BY 4.0. `news.webp`: Ravenmore, CC BY 3.0.

### Upgrade icons (`public/assets/ui/up`)
White glyphs from game-icons.net by Lorc and Skoll (**CC BY 3.0**), recoloured on tiles; the 強化 tab icon is from Ravenmore's icon pack (CC BY 3.0). See `CREDITS.txt` there.

### Monsters from OpenGameArt (`public/assets/mon2`)
Baked by `tools/mon_bake` (Blender): converted, simplified, clips refitted to a small skeleton, textures resized or re-baked. Slime, SpiderQueen, UndeadMage and BoneGolem came without usable clips; their motion is procedural (`configs.py`). Page = opengameart.org/content/...

| Files | Page | Authors | License |
|---|---|---|---|
| Orc, Triton, Scorpion, Stalker | orc-3d, triton-3d, scorpion-3d, stalker-3d | Guillaume "GuieA_7" Englert | CC BY-SA 4.0 |
| GobShaman | goblin-shaman-and-high-shaman | Amstrad, Clint Bellanger, Danimal | CC BY-SA 4.0 |
| WolfRider | goblin-wolf-rider | Micket, Poss, Clint Bellanger, Danimal | CC BY-SA 4.0 |
| Boar, ArmorBoar, BoarRider | boar-enemies | Myname, Clint Bellanger, Danimal | CC BY-SA 4.0 |
| Ogre | sinbad-the-ogre | Zi Ye | CC BY-SA 3.0 |
| Minotaur | charging-minotaur | Danimal, Clint Bellanger | CC BY 4.0 |
| Mimic | treasure-chest-mimic | Arrangemonk | CC BY 4.0 |
| GolemStone, GolemFire, GolemIce | fireicestone-golem | umask007, textures yughues | CC BY 3.0 |
| BoneGolem, Slime | bone-golem, oozey-the-slime | Mophs (bone golem concept: Nubux) | CC BY 3.0 |
| Cerberus | animated-cerberus | Clement Wu, Nikolaus & Botanic | CC BY 3.0 |
| UndeadMage | undead-mage | Dmitry Porotnikov | CC BY 3.0 |
| SpiderQueen, Beetle | spider-boss-practice-hand-paint, escarabajo-3d | esbxp | CC BY 4.0 |
| SkeletonBow, BoneLord, Wolf, Rat | animated-crossbowman-skeleton, animated-boss, animated-wolf, animated-rat-0 | CoinCoin | CC BY 4.0 |
| Outlaw | skeleton-outlaw-3d-character | KevDev | CC0 |

The CC BY-SA files above, as modified here, stay under the same CC BY-SA license.

### Signature skill props (`public/assets/sig`)
Downloaded through the Sketchfab API, licence field checked for each (2026-12). Reduced to one centred, unit-sized model with small textures.

| 用途 | 素材 | 作者 | ライセンス | 変更 |
|---|---|---|---|---|
| 固有スキルのグローブ | [Boxing Glove](https://sketchfab.com/3d-models/none-5b464201104949e09f77f2d1cf8b60c3) | Incg5764（Sketchfab） | CC BY 4.0 | 軽量化 |
| 固有スキルのドローン | [Free Stylized Sci-Fi Scout Bot](https://sketchfab.com/3d-models/none-c7e12dcc8f4d417f92c46767eb13a27a) | PolyOne Studio（Sketchfab） | CC BY 4.0 | 軽量化 |
| 固有スキルのスピーカー | [Stylised Kawaii Cat Speaker](https://sketchfab.com/3d-models/none-0437ed1658d04a70bc09ff00846ca2d7) | Biya（Sketchfab） | CC BY 4.0 | 軽量化 |
| 固有スキルのイモ | [Potato yellow](https://sketchfab.com/3d-models/none-b7ca70145a904a58a8752eca4912bc89) | zufari4（Sketchfab） | CC BY 4.0 | 軽量化 |
| 固有スキルのハチ | [Beee ,  bumblebee](https://sketchfab.com/3d-models/none-816b3d1876434439bb02b6046d51ca32) | i.deal3d（Sketchfab） | CC BY 4.0 | 軽量化 |
| 固有スキルの魚 | [Fish Animated](https://sketchfab.com/3d-models/none-665ab73155a44d91908519d84e5fd002) | Pia Krensel（Sketchfab） | CC BY 4.0 | 軽量化 |
| 固有スキルの木の根 | [Branches with leaves on it](https://sketchfab.com/3d-models/none-03af19ef7ec8447cba662debe4c7ed74) | anyaachan（Sketchfab） | CC BY 4.0 | 軽量化 |
| 固有スキルの月 | [MOON model](https://sketchfab.com/3d-models/none-c26ae86c07404779a54f3621170714bf) | CookieDough（Sketchfab） | CC BY 4.0 | 軽量化 |
| 固有スキルの鎖 | [CHAIN](https://sketchfab.com/3d-models/none-9796edb9c68f4220b4491e5cf14eeca0) | Kroko.blend（Sketchfab） | CC BY 4.0 | 軽量化 |
| 固有スキルのアゴ | [Dinosaur Skull](https://sketchfab.com/3d-models/none-177bf60237e4480b908af659afef61e1) | UJJWAL CHAUHAN（Sketchfab） | CC BY 4.0 | 軽量化、上下のアゴに分割 |

Icons (`public/assets/ui/sig`): Painterly Spell Icons, J. W. Bjerk, CC BY 3.0.

### Scenery (`public/assets/scene`)
Models standing in the ten fields, set up in `src/world/scenery.ts`. Downloaded through the Sketchfab API, licence field checked for each (2026-12). Reduced to one centred, unit-sized model with one small colour texture.

| 素材 | 元の名前 | 作者 | ライセンス | 変更 |
|---|---|---|---|---|
| たる | [Stylized wooden barrel](https://sketchfab.com/3d-models/stylized-wooden-barrel-b28c329eb3414cdaa55c28980857c479) | SantyFrow | CC BY 4.0 | 軽量化 |
| ベンチ | [Bench Stylized](https://sketchfab.com/3d-models/bench-stylized-ee9269517e1441b898ae25f6128bd969) | salmonclosebeta | CC BY 4.0 | 軽量化 |
| 青い屋根の家 | [Stylized Medieval House / FREE](https://sketchfab.com/3d-models/stylized-medieval-house-free-b43fb5db5bf646949ed77948c8291694) | Sem | CC BY 4.0 | 軽量化 |
| ボート | [Stylized Low Poly Rowboat with Paddles](https://sketchfab.com/3d-models/stylized-low-poly-rowboat-with-paddles-f2c35c716f32474e96cce3625073e6b8) | Muyaya Concept | CC BY 4.0 | 軽量化 |
| 赤い橋 | [Japanese Red Bridge](https://sketchfab.com/3d-models/japanese-red-bridge-e7ac6307962a49aeb2a1e306474d025d) | annazhangg | CC BY 4.0 | 軽量化 |
| 丸太小屋 | [Log Cottage](https://sketchfab.com/3d-models/log-cottage-7bcfeb200af14a6da3ca0e20562bd930) | Duznot | CC BY 4.0 | 軽量化 |
| サボテン | [Cactus Lowpoly](https://sketchfab.com/3d-models/cactus-lowpoly-91b5dae5005d41409fed137a1c660704) | Hene | CC BY 4.0 | 軽量化 |
| 荷車 | [Stylized Wooden Cart](https://sketchfab.com/3d-models/stylized-wooden-cart-0c91667c8aaa417b8fcb80621ef128cf) | BartekHere | CC BY 4.0 | 軽量化 |
| ちょうちん | [Japanese Lamp / Chōchin](https://sketchfab.com/3d-models/japanese-lamp-chochin-6fd5dcdb4702409a8be04e5f0fb2c316) | i bull your wife | CC BY 4.0 | 軽量化 |
| 石柱 | [An Ancient Column](https://sketchfab.com/3d-models/an-ancient-column-130c275ec15f452e8bc4e9f2c24fbbb1) | anlgncr1 | CC BY 4.0 | 軽量化 |
| わらぶきの家 | [Small Stylized House](https://sketchfab.com/3d-models/small-stylized-house-be5c115c4dca494881b87409e6246289) | catzer | CC BY 4.0 | 軽量化 |
| カニ | [Crab Claw Attack](https://sketchfab.com/3d-models/crab-claw-attack-dcf0e226564b4ec3b18dd5a93e6e8110) | cubemelongames | CC BY 4.0 | 軽量化 |
| 木箱 | [Stylized Wooden Crate (Box).](https://sketchfab.com/3d-models/stylized-wooden-crate-box-1745fd7ace2846bba2b34e31a448049a) | Boris | CC BY 4.0 | 軽量化 |
| 水晶 | [Magic Crystal Cluster / Gem Rock - Low Poly](https://sketchfab.com/3d-models/magic-crystal-cluster-gem-rock-low-poly-1b59ce97e53d4c1a8dc022380588dd70) | wallstreetgoat | CC BY 4.0 | 軽量化 |
| 柵 | [Low poly textured fence](https://sketchfab.com/3d-models/low-poly-textured-fence-04b400b2b0f5485998c7a7bd00b719b8) | dasWarder | CC BY 4.0 | 軽量化 |
| たき火 | [Campfire](https://sketchfab.com/3d-models/campfire-a77f7cc689d04b05842ffa86fff3056f) | Callum Behrendt | CC BY 4.0 | 軽量化 |
| あずまや | [Low Poly Garden Gazebo](https://sketchfab.com/3d-models/low-poly-garden-gazebo-c7291c7bf89944dab0af896d0392c012) | Henna Atay | CC BY 4.0 | 軽量化 |
| プレゼントの箱 | [Rio's Presents](https://sketchfab.com/3d-models/rios-presents-75885414705440bf8c04577d79c18907) | ᖇIᗝᔕ丅ᗩᖇᒪIᑎ | CC BY 4.0 | 軽量化 |
| 光るキノコ | [Stylized glowing mushrooms](https://sketchfab.com/3d-models/stylized-glowing-mushrooms-c041db2908ba4bf0a028af10436e1582) | RiZoRuS77 | CC BY 4.0 | 軽量化 |
| 干し草 | [Hay bales](https://sketchfab.com/3d-models/hay-bales-d6e087f9a2a9416c94918f0503943c17) | Zbrojmistrz | CC BY 4.0 | 軽量化 |
| 氷の柱 | [Ice Spire - Free Download](https://sketchfab.com/3d-models/ice-spire-free-download-d725330487114211a4ca05a781eab321) | chrismartin1337 | CC BY 4.0 | 軽量化 |
| イグルー | [Igloo](https://sketchfab.com/3d-models/igloo-224f673917e6486eb08c496baf77ce84) | Vera4Art | CC BY 4.0 | 軽量化 |
| つぼ | [Low poly Egyptian jar](https://sketchfab.com/3d-models/low-poly-egyptian-jar-c4d68970fc984fc6ac56890bfac34565) | SkyFightUltra | CC BY 4.0 | 軽量化 |
| 和風の家 | [(DAE) Final Assignment Milestone: House](https://sketchfab.com/3d-models/dae-final-assignment-milestone-house-58a9edfc71ab4adc869061d4e5e862d1) | Joan Tieu | CC BY 4.0 | 軽量化 |
| ラベンダー | [Flower](https://sketchfab.com/3d-models/flower-8285d71edcaf47ac9b54b5619704f8db) | PropShop™ | CC BY 4.0 | 軽量化 |
| 灯台 | [Lighthouse / Coastal Tower - Low Poly](https://sketchfab.com/3d-models/lighthouse-coastal-tower-low-poly-1d3cea1af47b4b969ef19e4e45d63214) | wallstreetgoat | CC BY 4.0 | 軽量化 |
| 薪 | [Log Pile (Game Ready / 2K PBR)](https://sketchfab.com/3d-models/log-pile-game-ready-2k-pbr-3f4205a30a7d4adda50c775fb8cce06c) | Meerschaum Digital | CC BY 4.0 | 軽量化 |
| 睡蓮 | [Stylized Low Poly Exotic Plants Collection](https://sketchfab.com/3d-models/stylized-low-poly-exotic-plants-collection-e72efa3ca7ee498086b9ca8daef71723) | bcoscuor | CC BY 4.0 | 軽量化 |
| まねき猫 | [Lucky cat with animation cute maneki neko](https://sketchfab.com/3d-models/lucky-cat-with-animation-cute-maneki-neko-23219ed332694bcd9ba8236b44f3e099) | Noth+ Studio | CC BY 4.0 | 軽量化 |
| 砂漠の岩 | [Low poly Desert Rocks asset pack](https://sketchfab.com/3d-models/low-poly-desert-rocks-asset-pack-f4200e8f693e49a28b59dd7f18e8dc65) | Gibbonsoft | CC BY 4.0 | 軽量化 |
| 苔の倒木 | [Fallen Log / Mossy Tree Log - Low Poly](https://sketchfab.com/3d-models/fallen-log-mossy-tree-log-low-poly-f8a3e230ad4a4b4fa98e5bd16e45e723) | wallstreetgoat | CC BY 4.0 | 軽量化 |
| オベリスク | [Stylized Egypt Obelisk](https://sketchfab.com/3d-models/stylized-egypt-obelisk-d9d21d9bbf164d3a8500d9dca4e66011) | Wah Marco | CC BY 4.0 | 軽量化 |
| ヤシの木 | [Stylized Palm Tree 1](https://sketchfab.com/3d-models/stylized-palm-tree-1-4856c3d5311840398790f28bb33ceef2) | andydp | CC BY 4.0 | 軽量化 |
| パラソルと椅子 | [umbrella, wooden chair](https://sketchfab.com/3d-models/umbrella-wooden-chair-f5c2c70847bf43b9a6d2ce30126bb347) | quyrommap | CC BY 4.0 | 軽量化 |
| かぼちゃ | [Stylized pumpkins =)](https://sketchfab.com/3d-models/stylized-pumpkins-18a2a3a46bea48389eab0cdfdb351d0e) | Snicks | CC BY 4.0 | 軽量化 |
| 大きな骨 | [Rib-cage bones low poly prop](https://sketchfab.com/3d-models/rib-cage-bones-low-poly-prop-0390dbf638c94cefa14b2d608b015e48) | Eirik Sundby | CC BY 4.0 | 軽量化 |
| 岩のアーチ | [Archway Rock Formation](https://sketchfab.com/3d-models/archway-rock-formation-4db2b936751a4aa89af6b2afeca05248) | NE14ABJ | CC BY 4.0 | 軽量化 |
| 石碑 | [SunderedRuneArch](https://sketchfab.com/3d-models/sunderedrunearch-57fb25fc13784f53971f7bbffc5e16bd) | tshahrom | CC BY 4.0 | 軽量化 |
| 桜の木 | [FREE LOW POLY SAKURA TREE](https://sketchfab.com/3d-models/free-low-poly-sakura-tree-02c5ca153e8e4e86920690b07146352b) | juansan0 | CC BY 4.0 | 軽量化 |
| 砂の城 | [Low Poly Sandcastle](https://sketchfab.com/3d-models/low-poly-sandcastle-334d12de28f143239c376e38398a3838) | gabrielmendesm | CC BY 4.0 | 軽量化 |
| 貝がら | [Purple Seashell](https://sketchfab.com/3d-models/purple-seashell-04d9983ba04242fe99182d4506ea0714) | Meerschaum Digital | CC BY 4.0 | 軽量化 |
| 立て札 | [Stylized Low Poly Wooden Sign Post / Free](https://sketchfab.com/3d-models/stylized-low-poly-wooden-sign-post-free-3d108a3e9b7e4eb097ee3c35d6dbf545) | Null__ | CC BY 4.0 | 軽量化 |
| そり | [low poly sled](https://sketchfab.com/3d-models/low-poly-sled-78e3ede6b92f4bbabf37958f4e7b0ef0) | sam | CC BY 4.0 | 軽量化 |
| 雪だるま | [Snowman / Winter Snowman - Low Poly](https://sketchfab.com/3d-models/snowman-winter-snowman-low-poly-61766a6f250749d0a09fbf8958333769) | wallstreetgoat | CC BY 4.0 | 軽量化 |
| 雪の木 | [Low-Poly Snow-Covered Pine Tree](https://sketchfab.com/3d-models/low-poly-snow-covered-pine-tree-b3ff9b8874304c35a54de99a1c55f271) | Msls | CC BY 4.0 | 軽量化 |
| 石像 | [Ancient Statue Low Poly2](https://sketchfab.com/3d-models/ancient-statue-low-poly2-b122d553d6fe410ba8d675c008e418d0) | Gultch | CC BY 4.0 | 軽量化 |
| ヒトデ | [Low Poly Starfish](https://sketchfab.com/3d-models/low-poly-starfish-4a763a1c211044089b1315f9f025b027) | gabrielmendesm | CC BY 4.0 | 軽量化 |
| 街灯 | [Stylized Street Lamp](https://sketchfab.com/3d-models/stylized-street-lamp-ea693b08bbff413ba634f3ae5efd8969) | lazarys | CC BY 4.0 | 軽量化 |
| ひまわり | [Sunflower Low Poly](https://sketchfab.com/3d-models/sunflower-low-poly-1980572e146045ac93f53ab83f89b7cd) | konomori | CC BY 4.0 | 軽量化 |
| サーフボード | [Low Poly Surfboards](https://sketchfab.com/3d-models/low-poly-surfboards-b1ba04cd49ef417db7c5f5bfdd7d2ff0) | gabrielmendesm | CC BY 4.0 | 軽量化 |
| テント | [Stylized Green Camping Tent 3D Model](https://sketchfab.com/3d-models/stylized-green-camping-tent-3d-model-1ea1bd60db43497490e8b23ae39b037d) | mata | CC BY 4.0 | 軽量化 |
| 鳥居 | [Japanese Torii Gate](https://sketchfab.com/3d-models/japanese-torii-gate-2027a248de1b4b70985ff97e708fb50d) | Sahir Virmani | CC BY 4.0 | 軽量化 |
| 石灯籠 | [Japanese stone lantern](https://sketchfab.com/3d-models/japanese-stone-lantern-342b700cedb2401e8ac883c2b32567c9) | Huargenn | CC BY 4.0 | 軽量化 |
| 井戸 | [Stone Well Stylized](https://sketchfab.com/3d-models/stone-well-stylized-afcddfb8ad324492a634be9d2769062f) | Edmund 3D | CC BY 4.0 | 軽量化 |
| 風車 | [Windmill Stylized](https://sketchfab.com/3d-models/windmill-stylized-a7780e3667954bbf97bb619cb8a3e272) | _Alexandr | CC BY 4.0 | 軽量化 |

### Weapons from Sketchfab (`public/assets/arms`)
All **CC BY 4.0** (license field of the Sketchfab API, checked 2026-12). Turned to one pose (grip at the origin, tip along +Y), simplified to 4,000 triangles at most, textures reduced to WebP, flat shading at run time. `icons.json` holds pictures rendered from the same models. Game names are ours.

| File | Name in the game | Original title | Author | Page |
|---|---|---|---|---|
| 28897c | ルーンの大剣 | Stylized Sword | Agata Wilczek | https://sketchfab.com/3d-models/stylized-sword-28897cc3c47a452ebd5624c758b6dce4 |
| f12a0a | 氷夜の大剣 | Great Sword of Frozen Night | ZugZug Art | https://sketchfab.com/3d-models/great-sword-of-frozen-night-f12a0a057b114e28ae84e4530c1e851b |
| 4bba1d | 血薔薇の剣 | Bloody Rose Sword / FREE | nodgerty | https://sketchfab.com/3d-models/bloody-rose-sword-free-4bba1db2138b473084a041564065013f |
| 61983d | 深淵の剣 | Abyssal Sword | LordCinn | https://sketchfab.com/3d-models/abyssal-sword-61983db049244badb71f62df06e8dfa0 |
| e53f00 | 紫電の機械剣 | Aetheris Edge - 3D Model Stylized | IGANIX_ART | https://sketchfab.com/3d-models/aetheris-edge-3d-model-stylized-e53f0057c3f541589b4b63509233d3ee |
| cb3b3d | 炎の剣 | Swordtember 2022 Day 17-B: Fire & Stone | Liberi Arcano | https://sketchfab.com/3d-models/swordtember-2022-day-17-b-fire-stone-cb3b3d3c91a84cc1a15addbfbf41f8c8 |
| b731f5 | 古代の氷剣 | Stylized Ice Sword | stayalivedudexxx | https://sketchfab.com/3d-models/stylized-ice-sword-b731f562b8144b1eb3d3ba28f0e88e15 |
| 9583b8 | 氷の魔剣 | Ice Magic Blade - GameReady | Andrew | https://sketchfab.com/3d-models/ice-magic-blade-gameready-9583b8fa110b4c9293f0b7e971b96ea0 |
| 0b98e4 | 水晶の剣 | Crystal Sword - Sword | Wawann | https://sketchfab.com/3d-models/crystal-sword-sword-0b98e49ee5854fbdb5a5402b73796d5b |
| 5134d3 | 蒼割れの大剣 | Fantasy Swords Ice and Fire | Hawtor Studio | https://sketchfab.com/3d-models/fantasy-swords-ice-and-fire-5134d30233de4dbf9c03bca45ed0af06 |
| 5134d3b | 溶岩の大剣 | Fantasy Swords Ice and Fire | Hawtor Studio | https://sketchfab.com/3d-models/fantasy-swords-ice-and-fire-5134d30233de4dbf9c03bca45ed0af06 |
| b910e4 | 紫水晶の剣 | Crystal Sword | Darren McNerney 3D | https://sketchfab.com/3d-models/crystal-sword-b910e448ba544457b3192531b3fdb1e9 |
| b91d50 | 黒と黄の大剣 | Levitron - GreatSword | Wawann | https://sketchfab.com/3d-models/levitron-greatsword-b91d50762282401cacbdbf8e563f8a4c |
| d3a1f4 | 古王国の聖剣 | Holy Greatsword of the Ancient Kingdom | Bl4ckGh0st | https://sketchfab.com/3d-models/holy-greatsword-of-the-ancient-kingdom-d3a1f493ed4d4d0aa5ad63da7a16bd33 |
| 3f52be | 黒の魔剣 | Magic Sword | Hovl | https://sketchfab.com/3d-models/magic-sword-3f52be6700af45a884d9ee65aabeff3c |
| 931fed | 白銀の氷剣 | Ice sword | Hovl | https://sketchfab.com/3d-models/ice-sword-931fed1aeedc4d6baf39a58b120c7e95 |
| 1176c4 | 青水晶の剣 | Crystal Sword | otzee | https://sketchfab.com/3d-models/crystal-sword-1176c4ba2b644106bc4c1e9fd804b489 |
| 3dff7f | 騎士の両手剣 | Free Stylized Weapons V1 | HotstrikeStudio | https://sketchfab.com/3d-models/free-stylized-weapons-v1-3dff7fc1f1ec420d85740b9891bfea8b |
| 54d55f | 波刃の剣 | Fantasy Longsword | Faber | https://sketchfab.com/3d-models/fantasy-longsword-54d55faea12a47ff83b7c941ed16e395 |
| 2a3381 | つぎはぎの剣 | Stylized sword - Lowpoly (Free download) | EduardoIkeda | https://sketchfab.com/3d-models/stylized-sword-lowpoly-free-download-2a3381c429f7497a91a02f26cefde67a |
| 0a2e5d | ずんぐり剣 | Cartoon Sword | Jan | https://sketchfab.com/3d-models/cartoon-sword-0a2e5dff453540739d85bdeb72baf75d |
| 1f2044 | 氷の光刀 | Ice Sword | Wisnu_Pandoyo | https://sketchfab.com/3d-models/ice-sword-1f2044e52c804d1aac116f0757f2d6c6 |
| 85f4de | 氷晶の刀 | Ice Sword | NechoFell | https://sketchfab.com/3d-models/ice-sword-85f4deecea8f4c66b90cb3d6a313885b |
| 66b884 | 白刃の刀 | Stylised katana | LP Cupcake | https://sketchfab.com/3d-models/stylised-katana-66b8847835f24471b20a3f737716ee4d |
| 7ee603 | 紺の直刀 | Stylized Katana | Rico Peters | https://sketchfab.com/3d-models/stylized-katana-7ee603ed949142bfbe6e833d431f53e4 |
| bee693 | 赤柄の刀 | Katana | Joan LP | https://sketchfab.com/3d-models/katana-bee6931856084cd4886b2901226bca6a |
| 35ab76 | 黒鴉の大鎌 | Raven Scythe | MightyPinecone | https://sketchfab.com/3d-models/raven-scythe-35ab76c41cab4dee92c8d93f54dbf80a |
| d67ee1 | 花飾りの大鎌 | Fantasy Scythe | Amarveer | https://sketchfab.com/3d-models/fantasy-scythe-d67ee199290f4215805fcd478d693b1a |
| 0c7496 | 古びた大鎌 | Stylized Scythe | RomanMaksy | https://sketchfab.com/3d-models/stylized-scythe-0c74966d680d4332b25fcef8ce1b07fd |

### Monsters from Sketchfab (`public/assets/mon2`)
All **CC BY 4.0** (license field of the Sketchfab API and the `license.txt` in each download, checked 2026-12). Page = sketchfab.com/3d-models/... Baked with `configs2.py`: seams welded, simplified, colour baked from the full model onto the light one, pedestals and props removed. Only MushBoss and RockGolem use their authors' own clips. The others got a skeleton (joints measured per model, weights by distance through the body, `rig.py`) and the CC0 clips the heroes use; dragon, crab, plant and mimic are keyed by hand. The author tags the UFRE Studio and dartuchiwa models as AI-assisted.

| Files | Page | Author |
|---|---|---|
| SkelSoldier | skeleton-soldier-lowpoly-handpainted-bc99564d420e43179a04dfb01be0dc69 | UFRE Studio |
| SkelCaptain | skeleton-captain-lowpoly-handpainted-c56192b60ea84c3f8b0556cdf8fec59a | UFRE Studio |
| SkelGeneral | skeleton-general-lowpoly-handpainted-676e64d62ea74a34a0a53de02708a68c | UFRE Studio |
| SkelMage | skeleton-mage-lowpoly-handpainted-81c7fd23f037440685f84ab19321864b | UFRE Studio |
| GobBandit | goblin-bandid-handpainted-458f231242b146c9be8aa250639025e1 | UFRE Studio |
| GobKnight | lord-goblin-knight-handpainted-536bb3bf84ff49ae9e32db0b689e7b53 | UFRE Studio |
| GobCommander | lord-goblin-commander-d812edf05a794206be263fde0a08c64f | UFRE Studio |
| GobKing | goblin-king-handpainted-bb157868953c441fb2fa5e549b1b1522 | UFRE Studio |
| DarkGolem | dark-golem-lowpoly-handpainted-0dc71672c2514937bf0f07895d8c1f79 | UFRE Studio |
| RedDragon | dragon-handpainted-lowpoly-f1bd4fec08ae4b00a461b09f2f62a5c1 | UFRE Studio |
| BullKnight | bull-knight-a8a7c1ad3b844b769a55580810a90aa0 | Vlad Chok |
| OrcBerserk | orc-berserk-warrior-character-low-poly-f36078bb31834f7dacd1d650a43b24be | mezuna |
| Backstabber | goblin-backstabber-male-19bb180a0dd3486da3a10446faca52de | milakpro |
| MushBoss | mushroom-boss-game-ready-with-animations-ee611e4925e94a98baa4cfd3d89d3449 | iamjohnhult |
| RockGolem | drugdor-the-golem-animated-19c1855bdb2c4cdc89da2cfb64da48cf | Phons |
| FireDrake | fire-monster-dae15e29dffd4b2eaeebbd9b0cb85b24 | dartuchiwa |
| PotPlant | monster-plant-b7e677ebca4e4b6ea247fba10a356bd4 | Batuhan13 |
| CrabEarth, CrabFire, CrabWater | stylized-fantasy-elemental-crab-973d95cc00f041df84fc46ff87ffdbd1 | jia0 |
| SandGolem | sand-golem-41346d6cff3646809ee8af11da9882ef | Yury Misiyuk |
| ChestMimic | mimic-c9e7bcd82b5a4c17a12a31768d991b9c | glenatron |
| EarBat | rpg-monster-bat-free-download-ace4909297244470ae9769f308014d50 | SEMA Game Studio |
| MushMerchant | mushroom-merchant-animated-d7190f908dbf44178e60f303f20ce2cd | Crazicide |
| GobCook | cook-goblin-game-ready-character-567b32a91c0946099f6f2418fae3c68b | Klayzen |
| SpikeShroom | spike-mushroom-ae6e49aabfb34296b2287f2b7591ab27 | rubinoffalan |
| SkelWarrior | skelet-warrior-1337edb8b567486aa22f15b519e60c4d | EvgeshQa |
| RoosterHero | legendary-chicken-warrior-animated-35-motions-4c7deda095d64f8cb0e4b8c5277d1f19 | Jungle Jim |
| SnowBrute | snowman-monster-e49e299a729e43928b5817b6c28158ad | Batuhan13 |
| AxeOrc | low-poly-orc-62f1637181cb4f6aa38897f5b7ab5edf | Riltariki |
| RedWyvern, NightWyvern | stylized-redblack-dragon-5aba72274f2f4036b9e322f59492ac22 | BBangzip |
| MagmaHound | infernal-magma-hound-free-lava-creature-asset-bd8290074df34eb99f174edb176fcc46 | Yury Misiyuk (Tim0) |
| EmberDragon, FrostDragon | stylized-blackwhite-dragon-ef9bafe6fb644355addadf2e5a0e7bfd | BBangzip |
| ScytheWolf | skawg-end-boss-animated-085694174564415f8c3f925a45a9a7c3 | ChristopheBorgers |
| Naga | naga-dragon-serpent-stylized-fantasy-monster-2fb96bd7a3c543eeabfb3868107ed4a4 | JoePrimal |
| BladeMino | minotaur-low-poly-e822f283ec9f4985a19e6d60d0b26823 | Toni García Vilche (zul_gv) |
| UndeadMino | undead-minotaur-f59fc62b23bc4031995f62b340993481 | M_Thimmig |
| ClawCherub | red-cherub-6daf0cd669934d1cae88e31fedfa183f | Spinnee |

From EarBat on the models are baked with `configs3.py`, which also covers these CC0 ones: ZombieSquirrel and ForestGiant (opengameart.org/content/undead-squirrel-animated, forest-monster; CDmir, textures with TinyWorlds) and BuffWolf (vtubeme.com/free-vrm-avatars/cc0/buffedwolf; Polygonal Mind, the .vrm says CC0). SnowBrute to ClawCherub are baked with `configs4.py`; the two dragon models each hold two colours, used as separate bosses.

### Signature skill band
On a cast (`ui.skillCast(-1)`, `.cutin` in `style.css`) two brush strokes in the hero's colour run across near the top, the hero leaps onto them with a drawn sword and the skill's name is written in Reggae One; it lasts 1.5 seconds and the fight stays visible. She holds the weapon in use: `src/game/sigpic.ts` puts `public/assets/cut/<hero>.webp` and the weapon from `arms0–2.webp` (rendered from the game's own models in the same pose) together at the grip, once whenever one of them changes.

### Gacha cut-in art (`src/ui/cut`)
| Files | Source | Author | License |
|---|---|---|---|
| sky_R, sky_SSR | opengameart.org/content/three-sky-backgrounds-day-sunsetsunrise-night (cropped, recoloured) | infitek | CC BY 4.0 |
| sky_SR, sky_0 | opengameart.org/content/perfectly-seamless-night-sky (cropped, recoloured) | Snabisch | CC0 |
| halo, vine, crest, corner | openclipart.org 222493, 308076, 294542, 280584 (filled with gold) | GDJ | CC0 |
| src/ui/title/group (title picture) | rendered from the game's own avatars and weapons (credited above); sky as in sky_R, ornament as in halo, sparkles from fx/particles | infitek / GDJ / as above | CC BY 4.0 / CC0 |
| site/icon-*, apple-touch-icon (home-screen icon) | Mofi (credited above) on a drawn two-colour background | wlily | CC0 |
| src/ui/title/logo | letters: github.com/fontworks-fonts/RocknRoll (converted to outlines); sword: weapon 28897c; ornament: halo | The RocknRoll Project Authors | SIL OFL 1.1 |
| src/ui/cut/stroke, dry (band of the signature skills) | openclipart.org 211152, 213817 (recoloured, cut) | Openclipart | CC0 |
| Reggae One (`src/fonts`) | github.com/fontworks-fonts/Reggae | The Reggae Project Authors | SIL OFL 1.1 |
| Kaisei Decol (`src/fonts`) | github.com/Font-Kai/Kaisei | The Kaisei Project Authors | SIL OFL 1.1 |

Monster colours are lifted to a common pale key while drawing (`paleOf` in `src/game/enemies.ts`), so new dark models fit in without repainting.

### Stages & hordes (update)
- Endless stages, 10 per chapter (1-1 … 1-10, 2-1 …). Each chapter has its own theme and monster line-up; x-10 is a **chapter boss** (bigger, ×2.2 HP, extra rewards).
- **Gear drops rarely**, only when a stage is cleared: 8%, or 25% on the tenth stage of a chapter. The first clear of 1-10 always gives one.
- **Enemy attacks are always red**: ground markings (white line, dark outline, blinking just before the blow), solid red bullets, and a red mark and slash for small enemies. Small enemies hurt with their swing, not by touch.
- **Strength comes from upgrades only.** Levels multiply HP and ATK by 1.08 (no cap, cost ×1.1 per level), gear adds a percentage, duplicates and skills come from the gacha. Clearing stages by itself gives no stats; upgrades bought during a fight apply at once.
- Difficulty compounds: `D(k) = (1 + 0.25k) · 1.118^k` drives monster HP, damage and boss HP; gold grows by 1.135 per stage (a further e^0.012 per stage after 4-10 and e^0.016 after 5-10, which keeps the later chapters playable up to 100-10). Normal stages are multiplied by `surge(k)`: flat in chapters 1–2, e^0.08 per stage from 3-1 to 6-10 (×25), then e^0.006. Expeditions keep the plain curve and pay the gold of the stage that is as strong (`likeStage`). x-5 (mid boss, ×1.4) and x-10 (chapter boss, ×1.6) are walls that need upgrades. Monsters also get faster and bosses attack more often. After 45 s a boss gets furious (damage and speed rise every 10 s).
- Each stage shows a **recommended power** on the same scale as the player's combat power (yellow while she is below it); the defeat card links straight to the upgrade screens.
- Readable packs: quota 40 → 90, 26 → 60 on the field, plus a **wave** from one side every 8 s, so there is always a way out. Hemmed-in heroes roll out through the widest gap, and they also roll out of telegraphed boss attacks and bullets. 
- Hero movement: acceleration-limited velocity, approach hysteresis with arrival easing, low-passed intent and a critically damped heading spring.

### Endless expedition (`src/game/expedition.ts`)
Opens after stage 1-5 from the button on the field. Floor follows floor without a reload (a new area every ten); strength rises by half a stage per floor, a boss waits on every fifth. HP carries over (4% back per floor, 25% after a boss), so a trip ends in defeat or by going home, and either way pays for the floors cleared: gold, stones (+5 per floor beyond the record), a level per ten floors for the hero in use and a chance of equipment from each tenth-floor boss. It runs in the background by the clock, 30 s a floor and 60 s a boss floor, while the stages go on and also with the page closed (`meta.exp`); the strength on leaving decides how deep she gets (`reach`, calibrated on fought expeditions). The button shows the time away, the floor and the progress on it, then that she is back. "見にいく" fights the present floor for real; leaving again hands it back to the clock. The first floor moves up with the stage cleared and the record. The button's icon combines Ravenmore's backpack and tome (see tab bar credit). Speed ×5 is available while looking in on an expedition only (`settings.expSpeed`); fast play is cut into short steps, so the outcome is the same as at ×1.

The halls (`src/world/dungeon.ts`): five looks, one per ten floors, put together from KayKit Dungeon Pack 1.0 by Kay Lousberg (www.kaylousberg.com, https://opengameart.org/content/kaykit-dungeon-pack-10, CC0). `tools/dungeon_bake/bake.py` thins the pieces out into `public/assets/dungeon/kit.bin`, `floor.py` renders the floor tile, `shaft.py` the menu's picture of the dungeon cut open (`src/ui/cut/shaft.webp`, five rooms that repeat seamlessly), `boss_sheet.py` the big bosses standing in it (`src/ui/cut/bosses.webp`, drawn from the game's own monsters; their credits are below).

### GPU memory on phones and tablets
Touch devices (and quality "ひくい", or `?lite`) load half-size textures from `public/assets/lite`, built by `tools/make_lite.py` (rerun it after changing effect, nature or avatar textures). Start-up GPU memory: about 380 MB instead of 960 MB. What is on screen changes, the memory does not grow: only the present and the last hero, the weapon in hand, her signature's props, and the monsters and scenery of this and the next stage are kept (`keepChars`, `dropToons`, `enemies.rest`, `sceneryNeeds`); everything else is freed and read again from the browser's copy. Textures measured on a phone-sized page: about 170–195 MB, flat over 26 heroes and 100 stages. If the browser still drops the WebGL context the page restarts by itself, the second time without shadows and bloom; after a third loss within two minutes it asks the player to close other tabs.

Avatars in `public/assets/vrm` have been through `tools/slim_vrm.py` (unused expressions dropped, vertex data rounded); run it on every new avatar before `make_lite.py`. Before the first screen the game loads the hero and what is seen around her: in this order her motions, the effects of her attacks and equipped skills (`FX_OF`: add new skills there), the stage's monsters, the field's plants (`loadFirst` in `src/core/assets.ts`, about 9 MB with the code; on a slow line it starts 12 s after the attacks are complete, without the rest). Sounds, the boss, other effects and other fields follow in the background (`loadRest`); menus load their pictures when opened and jump the queue. Arrived files are kept in IndexedDB. `npm run build:artifact` gzips the data and joins small files into packs in that order (`tools/pack-artifact.py`, read by `src/core/files.ts`). The host allows 512 files per page.
- Monster pictures live on the graphics card only while the current or next stage/area uses them (`enemies.rest`): about 260 MB in all, instead of 400 MB once every monster has been met.

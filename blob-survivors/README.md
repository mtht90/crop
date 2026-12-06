# ぷにぷにサバイバー (blob-survivors)

A cute 3D survivors-like browser game: survive a 5-minute run, with auto attacks and level-ups.
Inspired by the genre, but the stage, characters and game rules are original.

```
npm install
npm run dev      # http://localhost:5173
npm run build    # outputs to dist/ (static files; works under any path)
```

## Controls
| | PC | Mobile |
|---|---|---|
| Move | WASD / arrow keys | Drag anywhere = floating stick |
| Attack & aim | Fully automatic (locks onto the nearest enemy) | Fully automatic |
| Paint Burst | Space | Burst button (bottom right) |
| Pause | Esc / P | ⏸ button |
| Level-up | Click or keys 1–4 | Tap |

Gamepads are also supported: left stick moves, A bursts, Start pauses.

## Game overview
- **Territory paint (the core hook)**: every kill splashes our pink paint onto the meadow. On our paint you run 30% faster and attack 20% faster, while enemies are slowed 40% and take 25% more damage. Elites and bosses ooze violet goo, and from 1:15 goo rains down to take ground back; standing in it slows you. Painting fills the **Paint Burst** gauge: press Space / the burst button and every enemy standing on your paint is launched by a geyser, and the paint is spent.
- **5-minute run**: mini-bosses at 1:00, 2:00, 3:00 and 4:00 (Yeti → Treant → Cyclops → Cthulhu); the final boss "Golden Dragon" appears at 5:00. Defeat it to clear the stage.
- **Events**: surround rings, bat swarms, stampedes and similar (0:42 / 1:40 / 2:30 / 3:25 / 4:25).
- **12 weapons** (up to 6 slots, Lv1–8). A weapon at Lv8 that has its paired item evolves into its **evolved form** from a treasure chest.
- **11 passive items** (up to 6 slots, Lv1–5).
- **Pickups**: XP crystals (3 tiers), star coins, hearts, magnet stars, treasure chests (dropped by bosses).
- **Permanent upgrades** (Power Up): 12 stat upgrades bought with coins (attack, HP, defense, regen, move speed, cooldown, area, pickup range, XP, luck, coins, revive). Refunds are available.

### Weapons and evolutions
| Weapon | Evolution | Required item |
|---|---|---|
| Star Wand | Shooting Star Wand | Crown |
| Heart Orbit | Love Ring | Necklace |
| Thunder Staff | Thunder God's Staff | Ring |
| Spin Slash | Cherry Blossom Slash | Glove |
| Boomerang Axe | Twin Boomerang | Guardian Shield |
| Ice Shard | Blizzard | Holy Chalice |
| Crystal Meteor | Starfall Night | Grimoire |
| Magic Book | Sanctuary | Pouch |
| Light Bow | Arrow Rain | Pouch |
| Potion Bomb | Sea of Bubbles | Heart Piece |
| Throwing Knife | Thousand Knives | Key |
| Friends | Friends Assemble | Coin |

## Technical notes
- Three.js 0.180 + @pixiv/three-vrm, Vite, TypeScript. Everything is plain DOM UI with no framework.
- **Protagonist**: VRoid AvatarSample_E (VRM). Animations are retargeted from Quaternius UAL to VRM humanoid ahead of time and baked to JSON. Includes upper/lower-body layering (attacks drive only the arms over a stable torso), a subtle lean, head/eye aim tracking, blinking and expressions.
- **Enemy hordes**: one `InstancedMesh` per type with vertex animation (8-frame morph targets, interpolated per instance via `setMorphAt`). Hit flash, freezing and elite glow use a custom instanced attribute. Struct-of-arrays simulation with a uniform grid for neighbor search and separation; up to 900 enemies.
- **Effects**: real flipbooks (Unity VFX image sequences) and particle textures batched into instanced sprites (billboard, ground and velocity-stretch modes), with instanced decals, physical debris and a fixed pool of 6 point lights (no shader recompiles). Hit-stop, screen shake, slow motion, damage numbers.
- **Paint**: a toroidal 512² grid (0.25 m cells, two channels) stamped with real splat masks; the ground shader renders it as thick glossy liquid (noisy edges, normals from the thickness gradient, GGX-ish sun glint, fresnel, contact shadow).
- **Look**: FogExp2 + UnrealBloom + a custom "soft pink haze" pass, with drifting mist and falling cherry petals. The scattered nature props are chunked instances; trees standing between the camera and the player dissolve with dithering.
- **Icons**: rendered at runtime from the same 3D models, with no extra image assets.
- **Quality settings**: low (no shadows or post-processing, pixel ratio 1) / normal / high (transmission materials, 2048 shadows).
- `?q=0|1|2` forces the quality level. `?fixed` exposes `window.STEP(n)` for fixed-step test runs.

## Directory layout
```
src/core   render, input, audio, save, asset loading
src/fx     effect system (sprites, decals, debris, lights, damage numbers)
src/world  ground, nature, mist and petals
src/game   player, enemies, weapons, bosses, pickups, state, data, director
src/ui     DOM UI and icon generation
public/assets  external assets (converted / optimized)
```

## Credits (all external assets)
See the in-game "クレジット" (Credits) screen for the full list. Main assets:
VRoid Project (AvatarSample_E, CC0) / Quaternius (UAL, monsters, nature, RPG items, CC0) / Kay Lousberg (KayKit, CC0) /
Unity Technologies (VFX image sequences, CC0) / Kenney (particles, Splat Pack and audio, CC0) / Poly Haven, ambientCG (CC0) /
OpenGameArt: AnyRPG, OwlishMedia, rubberduck, wobbleboxx, JaggedStone, TinyWorlds, Zane Little Music, cynicmusic (CC0) /
M PLUS Rounded 1c (SIL OFL 1.1).

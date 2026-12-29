# インクリメンタルゲーム用 無料素材集

2026-12-29 時点。すべて商用利用可・無料。中身の見た目は `preview/` の一覧画像で確認できます。

## 1. 人気作の調査

Steam の「Incremental」タグ売上上位を取得し、うち 22 作はスクリーンショットも見て分類。価格は調査時の米国ストア表示(セール込み)、件数はレビュー総数。

### A. 一人称 3D「大量の○○を片付ける・掘る」系(2026 年後半の売上上位の中心)

| 作品 | 発売 | レビュー(好評率) | 価格 | 何をするか |
|---|---|---|---|---|
| Moon Sweepers | 2026-10 | 10,869 (81%) | $7.19 | 月面を歯ブラシから掃除。最大16人 |
| Berry Bury Berry | 2026-01 | 7,205 (97%) | $4.39 | ベリーを育てて穴に投げる |
| SCRAPSCRAP | 2026-12 | 5,489 (97%) | $7.99 | ロボットでゴミを解体 |
| Leaf it Alone | 2025-10 | 4,788 (95%) | $4.79 | 落ち葉掃除 |
| SHRED A BILLION | 2026-11 | 4,058 (96%) | $6.99 | 札束の山を処理 |
| Can 'Em All | 2026-10 | 3,861 (97%) | $5.59 | かわいい生物を缶詰に |
| Playrooms | 2026-11 | 3,181 (97%) | $5.59 | 散らばったボールを片付ける |
| No Asteroids | 2026-11 | 2,719 (94%) | $7.99 | 小惑星をつるはしで掘る |

### B. 2D・ドット/図形系

| 作品 | 発売 | レビュー(好評率) | 価格 | 画風 |
|---|---|---|---|---|
| Scritchy Scratchy | 2026-03 | 11,581 (94%) | $4.19 | ドット、机の上でスクラッチ |
| Booster Pack Heroes | 2026-11 | 2,920 (95%) | $6.99 | 黒背景にドット |
| How Many Dudes? | 2026-07 | 2,984 (92%) | $9.74 | 太線の手描き風 |
| Fortune Mill | 2026-06 | 2,672 (83%) | $4.79 | 黒背景+緑のドット |
| 10 Million Pixels | 2026-12 | 1,696 (88%) | $7.99 | 黒背景+光る点だけ |
| Nodebuster | ー | ー | $1.94 | 黒背景+単色の図形。ほぼ絵なし |

中間に Bills Must Be Paid(3D の机+2D のスキルツリー、7,993件・96%)。

### 共通点

「全部同じ画風」ではなく、上の 2 派に分かれる。両方で繰り返し見られたもの:

1. **アイコンを線でつないだスキルツリー**(暗い背景に四角い枠)
2. **画面を埋める大量の同じ物体**
3. **大きな金額・数字の表示**
4. **破片・光・粒子の派手な演出**
5. 短いゲームで $4〜10 前後

## 2. 素材

| フォルダ | 中身 | ライセンス | 向き |
|---|---|---|---|
| `3d/kaykit-resources` | **札束・コイン・金塊・宝石・鉱石・木箱** | CC0 | A(まずここ) |
| `3d/kaykit-*`, `3d/tiny-treats` | キャラ、武器、ダンジョン、森、六角地形、厨房 | CC0 | A |
| `3d/kenney-*` | 宇宙基地、工場コンベア、自然、食べ物、車、街 | CC0 | A |
| `3d/quaternius-kenney-mix` | モンスター、動物、宇宙飛行士、ブラスター等 | CC0 | A |
| `3d/polyhaven-realistic` | **つるはし・ハンマー・ほうき・月の岩・ゴミ袋**(写実) | CC0 | A |
| `3d/textures` | 地面・壁・木・金属 | CC0 | A |
| `2d/icons-game-icons.net` | 白い SVG アイコン 約4,180 個 | **CC BY 3.0(表記必須)** | スキルツリー |
| `2d/pixel-icons-pixelarticons` | ドット風 UI アイコン 約1,040 個 | MIT(許諾文を同梱) | スキルツリー、B |
| `2d/pixel-characters-items-kenney` | ドットのキャラ・道具 | CC0 | B |
| `2d/particles-kenney` | 火花・煙・光・魔法 | CC0 | 演出 |
| `2d/ui-kenney` | ボタン・枠・スライダー | CC0 | UI |
| `2d/boardgame-cards-kenney` | トランプ・チップ・サイコロ | CC0 | ギャンブル系 |
| `2d/hexagon-kenney`, `patterns-`, `splats-`, `palettes` | 六角タイル、背景柄、飛沫、配色 | CC0(配色の一部は MIT/パブリックドメイン) | B |
| `audio/sfx-kenney` | コイン・衝撃・UI・カジノ・SF・ジングル | CC0 | 両方 |
| `audio/sfx-kit` | 金銭音、ポップ音、上昇音など | CC0 | 両方 |
| `audio/music` | 戦闘曲 1 曲(BGM は不足) | CC0 | ー |
| `fonts` | 日本語対応: DotGothic16 / Dela Gothic One / RocknRoll One / Reggae One / M PLUS Rounded 1c。ほかは英数字のみ | OFL | UI |

### 使うときの注意

- **game-icons.net だけは表記が必要。** クレジット画面に使ったアイコンの作者名を入れる(フォルダ名=作者名)。例: `Icons made by Lorc, Delapouite (https://game-icons.net) / CC BY 3.0`
- フォントは単体で売らなければゲームに同梱してよい。MIT/OFL の文書は `licenses/` のものを一緒に入れる。
- Kenney / KayKit / Quaternius は公式サイトからではなく npm の再配布版から取得(公式側が自動取得を受け付けないため)。出所と CC0 の記載は `licenses/` にある。
- 3D は glTF(.glb/.gltf)。Unity では glTFast パッケージが必要、Godot はそのまま読める。`kaykit-*` と `kenney-*` には同じフォルダの PNG を参照する物があるので、**フォルダごとコピーする**。
- `kaykit-animations` の `rig-*` は動きだけのファイルで、開いても何も表示されないのが正常。

## 3. 手動で取るとよい無料素材

自動取得を拒否している、またはブラウザが必要なサイト。

- Kenney 公式(全パック CC0): https://kenney.nl/assets
- Quaternius(CC0。Ultimate Crops / Food が収穫系に合う): https://quaternius.com
- KayKit: https://kaylousberg.com
- itch.io 無料素材: https://itch.io/game-assets/free (ライセンスは作品ごとに違う)
- OpenGameArt: https://opengameart.org/content/1-bit-pack , https://opengameart.org/content/pixel-ui-pack-750-assets , https://opengameart.org/content/roguelikerpg-pack-1700-tiles
- Poly Haven の残り(CC0): https://polyhaven.com/models
- BGM: https://incompetech.com (基本 CC BY。表記が必要)
- 効果音: https://freesound.org (CC0 で絞り込む), https://sonniss.com/gameaudiogdc

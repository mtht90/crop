# 素材の置き場所

外部素材は配布条件(再配布禁止など)があるため、リポジトリには入れていません。
下の表のファイル名で、このフォルダに置いてください。足りないものは `npm run check-assets` で確認できます。

`npm run fetch-assets` で自動取得できるもの(★)は、手で置かなくても大丈夫です。

| 置き場所 | 中身 | 入手先 |
|---|---|---|
| `vrm/avatar_a.vrm` | AvatarSample_A | VRoid Hub(ログインしてダウンロード) |
| `vrm/avatar_b.vrm` | AvatarSample_B(学生服Ver) | VRoid Hub |
| `vrm/avatar_c.vrm` | AvatarSample_C | VRoid Hub |
| `vrm/ao.vrm` | 【Free model】Ao | VRoid Hub |
| `stage/kowloon.glb`(または `.gltf` / `.fbx`) | 九龍城砦ステージ(zip内の `glbデータ/Kowloon_B_Main.glb`) | BOOTH(プリメロ工房、無料) |
| `font/isego.otf`(または `.ttf`) | 異世ゴ(zip内の `Isego.otf`) | BOOTH(フロップデザイン、無料) |
| `anim/UAL1_Standard.glb` ★ | Universal Animation Library(CC0) | itch.io(Quaternius) |
| `sky/shanghai_bund_2k.hdr` ★ | 夜空(CC0) | Poly Haven |
| `audio/bgm_game.mp3` など | BGM・効果音 | 魔王魂・OtoLogic(`config.json` の `audio` を参照) |

- 音のファイルはなくても動きます(無音になります)。
- VRMがひとつもないときは、`vrm/dev_sample.vrm`(開発用)があればそれで動きます。
- ステージがないときは、テスト用の床で動きます(画面に表示が出ます)。
- 九龍城ステージがBlenderやFBXの形式の場合は、glbに書き出したものを置くのがおすすめです。
- 牢屋やスタート地点の位置は `config.json` の `stage` で調整できます(`null` なら自動で決めます)。

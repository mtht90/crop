# クレジット

## Battle for Wesnoth

`public/assets/` 以下のユニット画像(`units/`)、肖像画(`portraits/`)、効果音(`sfx/`)、音楽(`music/`)は
[Battle for Wesnoth](https://www.wesnoth.org/) プロジェクトの素材を加工したものです。

- 著作権: Battle for Wesnoth の開発者・アーティスト・作曲者の皆さん(各作者は Wesnoth のリポジトリ内 `data/core/about.cfg` を参照)
- ライセンス: GNU General Public License v2 以降
- 入手元: https://github.com/wesnoth/wesnoth
- 加工内容: チーム色への置き換え、焼き込みの影の除去、3 倍拡大、白い縁取り、横並びシートへの結合、肖像画の WebP 化、音声の MP3 化(`scripts/import_wesnoth.py`)

## フォント

Google Fonts の Kaisei Decol と Zen Maru Gothic(SIL Open Font License 1.1)を読み込んでいます。

## そのほか

盤・机・城・小物のテクスチャと形状は、すべてコード(`src/textures.ts`, `src/scene.ts`)で生成しています。

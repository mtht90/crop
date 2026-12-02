# COINFALL — ローグプッシャー

ブラウザ(スマホ・iPad 向け)で遊ぶ、3D ローグライク・コインプッシャー。

- 筐体はリアル寄り(PBR・反射・影・発光)、コインと UI はアニメ調(セル塗り・主線)。
- コイン 17 種・チャーム 20 種・ボス 6 種・全 12 ステージ + エンドレス、アセンション 5 段階。
- 物理: Rapier / 描画: three.js / ビルド: Vite + TypeScript。

## 開発

```
npm install
npm run dev        # 開発サーバ(--host 付きなので同一 LAN のスマホから確認できる)
npm run build      # dist/ に静的ファイル
npm run sim -- 4 0.45 starter   # ヘッドレスでバランス検証(Node 22+)
```

## 素材

- コイン形状: "FREE - Coin Pack" by ZenthosStudio(Sketchfab, CC BY 4.0)の16角形コインを流用し、テクスチャはアニメ調に描き直し。
- 画像: コインのドット絵・筐体テクスチャ・スロット絵柄・アイコンはコードで生成。
- 効果音: OpenGameArt の CC BY 3.0 素材(作者はゲーム内「クレジット」と `src/credits.ts` に記載)。
- フォント: Mochiy Pop One / Lilita One / Zen Maru Gothic(Google Fonts, OFL 1.1)。

## アーティファクト版

```
npm run build && node scripts/make-artifact.mjs <出力先>
```
出力先の index.html をページ、assets/ と sfx/ を付属ファイルとして公開する。

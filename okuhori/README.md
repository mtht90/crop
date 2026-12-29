# 億掘り

お金の埋まった山を一人称で掘り、1億円の借金を返すインクリメンタルゲーム(試作)。PC とスマホのブラウザで動く。

```bash
npm ci
npm run dev      # 開発
npm run build    # dist/index.html 1枚に全部入る
npm run balance  # クリア時間のざっくり計算
```

- 数値(値段・硬さ・お金の価値)は `src/data.ts` に全部ある。
- 素材は `../incremental-assets` から `npm run assets` で取り出し済み(`ffmpeg` が必要)。文言を変えて文字が欠けたら `scripts/fonts.sh`。
- セーブはブラウザの localStorage。

## 素材

- 3D: KayKit Resource Bits、Kenney Space Kit(CC0)
- 効果音: Kenney、SFX Kit by Wyzowl(CC0)
- アイコン: Lorc, Delapouite(https://game-icons.net / CC BY 3.0)
- フォント: Dela Gothic One、M PLUS Rounded 1c(SIL OFL 1.1)

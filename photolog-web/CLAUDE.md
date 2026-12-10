# フォトログ（Web / PWA 版）

写真専用ライフログ。起動 → 即カメラ → ボタン1つで **無音** 撮影 → 端末内に日付ごとに保存 → 毎日決まった時刻に通知 → タップでその日のスライドショー → カレンダーで過去の日を見返す。

ホーム画面に追加して使う PWA。Vite + TypeScript、フレームワークなし（`volley/` と同じ構成）。
`../photolog/` は先に作った Expo 版（iPhone への配布の手間から Web 版に切り替えた。参照用に残している）。

## なぜ Web か

- **iPhone でも完全に無音**: OS のシャッター処理を使わず、カメラ映像の1コマを canvas に描いて JPEG にするだけ。日本の iPhone の強制シャッター音の対象外。
- URL を開いて「ホーム画面に追加」で入る。ストア・開発者登録が要らない。
- 代わりの弱点: ①写真がブラウザ内保存なので消えうる ②時刻指定のローカル通知が Web に無い（→ 下の「通知」）。

## 画面とルート（`location.hash`）

| hash | 画面 | 状態 |
|---|---|---|
| なし | カメラ（起動直後） | ✅ |
| `#day-YYYY-MM-DD` | その日のスライドショー | ✅（最小版） |
| `#today` | 今日のスライドショー（通知タップの遷移先にする） | ✅ |
| `#calendar` | 月カレンダー | フェーズ3 |
| `#settings` | 通知時刻・バックアップ | フェーズ2 |

カメラは他画面を表示中・アプリが裏に回ったら `stop()` してトラックを解放する（iOS の緑ランプ/電池対策）。

## 撮影（`src/camera.ts`）

- `getUserMedia({ video: { facingMode: 'environment', width/height: ideal 3840x2160 }, audio: false })`。端末が出せる最大に近い解像度になる。
- `capture()`: `video` の今のコマを同じ解像度の canvas に `drawImage` → `toBlob('image/jpeg', 0.9)`。使い終わった canvas は幅0にしてメモリを返す（iOS 対策）。
- プレビューは `object-fit: contain`（写る範囲 = 保存される範囲）。
- 無音なので、白フラッシュ（+ 対応端末はバイブ）で撮影を知らせる。
- `https` か `localhost` でないとカメラは使えない。

## 保存（`src/db.ts`）

IndexedDB `photolog`、ストア `photos`:

```ts
{ id: number /* 自動 */, dateKey: 'YYYY-MM-DD', takenAt: number /* epoch ms */, blob: Blob /* JPEG */, width, height }
index byDate: [dateKey, takenAt]
```

- 日付キーは必ず `toDateKey()`（端末ローカル時刻）。`toISOString()` は UTC なので使わない。
- スキーマ変更は `DB_VERSION` を上げ、`onupgradeneeded` に `if (e.oldVersion < N)` を足す（既存手順は書き換えない）。
- 撮影時に `navigator.storage.persist()` を要求。iOS はホーム画面に追加したアプリなら「7日使わないと消える」対象外。
- それでもブラウザのデータ消去・アプリ削除で消えるので、**バックアップ（ZIP 書き出し / 日付フォルダごと共有）をフェーズ2で必ず入れる**。

## 通知（フェーズ4。サーバーが要る）

Web には「指定時刻にローカル通知」がない（Notification Triggers は実装されなかった）ので Web Push で送る。

- 端末: 設定画面で時刻を選ぶ → `PushManager.subscribe()`（VAPID）→ 購読情報・時刻・タイムゾーンをサーバーへ。
- サーバー: Cloudflare Workers の Cron（毎分 or 15分毎）で「今この時刻の購読者」に Push を送る。保存は D1 か KV。写真はサーバーに送らない。
- `sw.js`: `push` で通知表示、`notificationclick` で `./#today` を開く。
- iPhone はホーム画面に追加したアプリだけ Web Push を受けられる（iOS 16.4+）。
- サーバーを作るまでの代わり: 起動時に「今日まだ見ていない」なら今日のスライドショーを促すバナー。

## スライドショー（`src/show.ts`）

撮影順に全画面、3秒で自動送り。画面を左/中/右の3分割でタップ → 前 / 一時停止・再開 / 次。キーボードは ←→ と Space。Blob は `URL.createObjectURL` で表示し、閉じたら `revoke`。

## カレンダー（フェーズ3）

- 月グリッド自前実装（7列×最大6行）。月ごとに `byDate` を範囲で引いて日ごとの枚数と先頭1枚を出す。
- グリッド用にサムネイル（長辺 256px）を撮影時に別ストア `thumbs` に作る（フル画像を何十枚もデコードすると重い）。

## ロードマップ

1. ✅ カメラ・無音撮影・日付ごとの保存・今日の枚数・今日のスライドショー・PWA（オフライン起動）
2. 設定画面 + バックアップ書き出し + 写真の削除
3. カレンダー + サムネイル
4. 通知（Web Push + Cloudflare Workers Cron）

## コマンド

```bash
npm install
npm run dev        # http://localhost:5173（スマホ実機は https が要る → デプロイ先で確認）
npm run build      # tsc --noEmit && vite build → dist/
npm run icons      # public/icons/ を再生成（Pillow）
```

公開: `main` に入ると `.github/workflows/pages.yml` が GitHub Pages の `/photolog/` に出す。`public/_headers` は Cloudflare Pages / Netlify 用。

テスト: Playwright の Chromium に `--use-fake-device-for-media-stream --use-fake-ui-for-media-stream` を付けると擬似カメラで撮影〜保存〜スライドショーまで自動で確認できる。

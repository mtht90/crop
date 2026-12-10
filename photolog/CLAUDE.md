# Photolog — 写真専用ライフログアプリ

Expo + TypeScript。起動 → 即カメラ → ボタン1つで無音撮影 → 端末内に日付ごとに保存 → 毎日決まった時刻に通知 → タップでその日のスライドショー → カレンダーで過去の日を見返す。

Expo / React Native の一般ルール（Expo Router を使う、`npx expo install` で入れる、`ios/` `android/` を手で触らない 等）は `AGENTS.md` に従う。このファイルはアプリ固有の設計。

## 技術スタック（2026-12 時点で導入済みのバージョン）

| 用途 | パッケージ | 備考 |
|---|---|---|
| 基盤 | expo ~58 / react-native 0.88 / React 19.3 | New Architecture 前提 |
| ルーティング | expo-router ~58 | `src/app/` がルート |
| カメラ | react-native-vision-camera ^5.2 | v5 は Nitro ベース。`react-native-nitro-modules` / `react-native-nitro-image` が必須 peer |
| ファイル | expo-file-system ~58 | 新 API（`File` / `Directory` / `Paths`）。`legacy` は使わない |
| DB | expo-sqlite ~58 | `SQLiteProvider` + `useSQLiteContext` |
| 通知（未導入） | expo-notifications | フェーズ2で追加 |

**Expo Go では動かない。** VisionCamera はネイティブモジュールなので Development Build が必要（`npx expo run:android` / `run:ios`、または `eas build --profile development`）。

## 画面とルート

| ルート | 画面 | 状態 |
|---|---|---|
| `/` (`src/app/index.tsx`) | カメラ（起動直後に表示） | ✅ 実装済み |
| `/day/[date]` | その日の写真スライドショー（`date` = `YYYY-MM-DD`） | フェーズ3 |
| `/calendar` | 月カレンダー。撮影した日にサムネイル/ドット | フェーズ4 |
| `/settings` | 通知時刻の設定 | フェーズ2 |

カメラ画面から他画面へは小さなアイコン（カレンダー・設定）で遷移する。撮影ボタンは常に1つだけ。

## 無音撮影（最重要の制約）

`src/features/camera/silentCapture.ts` の `captureSilently()` に集約し、画面側はプラットフォーム差を知らない。

- **Android**: `CameraRef.takeSnapshot()`（= `PreviewView.takeSnapshot`）→ nitro `Image` → `saveToTemporaryFileAsync('jpg', 90)`。プレビューのキャプチャなので無音。
  - 解像度はプレビュー（≒画面）サイズ。ライフログ用途では十分と判断。
  - 確実性のため `implementationMode="compatible"`（TextureView）を指定。
- **iOS**: VisionCamera v5 の `takeSnapshot` は **Android 専用**（型定義に `@platform Android`）。
  - 暫定: `PhotoOutput.capturePhotoToFile({ enableShutterSound: false })`。ただし **日本など地域規制のある端末では OS が音を強制する** ので要件を満たさない。
  - 本対応（フェーズ1.5）: `react-native-vision-camera-worklets` を入れて `useFrameOutput` を追加し、ボタン押下フラグが立った次のフレームを `HybridFrameConverter.convertFrameToImageAsync(frame)` で `Image` 化して保存する（v4 の iOS `takeSnapshot` と同じ原理。動画パイプラインのフレームなので無音）。
- 無音なので、撮影時は画面の白フラッシュで視覚フィードバックを出す。

## 保存設計

### ファイル

```
<Paths.document>/photos/<YYYY-MM-DD>/<taken_at_ms>.jpg
<Paths.document>/thumbs/<YYYY-MM-DD>/<taken_at_ms>.jpg   ← フェーズ4（カレンダー用 256px 程度）
```

- 日付キーは **端末ローカル時刻**（`src/lib/date.ts` の `toDateKey`）。`toISOString()` は UTC なので使わない。
- DB には **ファイル名だけ** 保存し、URI は実行時に `photoUri(row)` で組み立てる（iOS はアプリ更新でコンテナの絶対パスが変わるため）。
- 撮影処理: 一時ファイル → `File.move()` で日付ディレクトリへ → DB INSERT。INSERT 失敗時はファイルを消して孤立ファイルを残さない。
- `Paths.document` はバックアップ対象。写真をカメラロールには書き出さない（アプリ内で完結）。

### SQLite（`photolog.db`、`PRAGMA user_version` でマイグレーション管理）

```sql
-- v1
CREATE TABLE photos (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  date_key  TEXT    NOT NULL,   -- YYYY-MM-DD（ローカル）
  taken_at  INTEGER NOT NULL,   -- epoch ms
  file_name TEXT    NOT NULL,
  width     INTEGER,
  height    INTEGER
);
CREATE INDEX idx_photos_date ON photos(date_key, taken_at);

-- v2（フェーズ2で追加予定）
CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
-- 'reminder_time' = 'HH:MM', 'reminder_enabled' = '1' | '0'
```

マイグレーションは `src/lib/db.ts` の `migrateDb`（`SQLiteProvider onInit`）に `if (version === N)` を追記していく。既存ステップは書き換えない。

## 通知（フェーズ2）

- `expo-notifications` のローカル通知のみ（プッシュサーバーなし）。
- 設定時刻で `SchedulableTriggerInputTypes.DAILY`（hour/minute）の繰り返し通知を1件だけ登録。時刻変更時は全キャンセル → 再登録。識別子は固定（`daily-reminder`）。
- 通知の `data` には日付を入れない（繰り返し通知は data が固定のため）。タップ時に `response.notification.date`（配信時刻）から `toDateKey()` で日付を決め、`/day/<date>` へ遷移。
  - コールドスタート: `Notifications.getLastNotificationResponse()` をルートレイアウトで確認。
  - 起動中: `addNotificationResponseReceivedListener`。
- その日の写真が0枚でも通知は出る（繰り返し通知は条件付きで抑止できない）。スライドショー側で「今日はまだ写真がありません」+ カメラへ戻るボタンを出す。
  - 将来「撮った日だけ通知」にしたくなったら、DAILY をやめて「今後7日分の単発通知をアプリ起動時に再スケジュール」方式に切り替える。
- Android 13+ の通知権限・通知チャンネル作成は設定画面で ON にしたタイミングで要求する（起動直後はカメラ権限だけ求める）。

## スライドショー（フェーズ3）

- `/day/[date]`: `listPhotosOn(db, date)` を撮影順に全画面表示、一定間隔（3秒）で自動送り、タップで一時停止/再開、左右スワイプで手動送り。
- 画像表示は `expo-image`（キャッシュ・フェード）を導入予定。

## カレンダー（フェーズ4）

- 外部カレンダーライブラリは入れず、月グリッドを自前実装（7列 × 最大6行）。
- 月ごとに `SELECT date_key, COUNT(*), MIN(taken_at) FROM photos WHERE date_key BETWEEN ? AND ? GROUP BY date_key` で取得し、撮影日に先頭写真のサムネイルを表示。
- サムネイルは撮影時に nitro `Image.resize()` で生成して `thumbs/` に保存（フル画像をグリッドで読むと重い）。

## ディレクトリ構成

```
src/
  app/                    # Expo Router のルートのみ（薄く保つ）
    _layout.tsx           # SQLiteProvider + Stack
    index.tsx             # → CameraScreen
  features/
    camera/
      CameraScreen.tsx    # 権限・プレビュー・シャッター
      silentCapture.ts    # プラットフォーム別の無音撮影
  lib/
    date.ts               # ローカル日付キー
    db.ts                 # スキーマ・マイグレーション・クエリ
    photoStorage.ts       # ファイル保存・URI 解決
```

画面ロジックは `features/<機能>/` に置き、`src/app/` のファイルは import して返すだけにする。

## ロードマップ

1. ✅ 撮影画面だけ動く最小版（Android は無音、iOS は暫定）
2. iOS 無音撮影（Frame Output 方式）← フェーズ1.5
3. 設定画面 + 毎日の通知
4. スライドショー
5. カレンダー + サムネイル
6. 仕上げ: 写真削除、ストレージ使用量表示、撮影時の触覚フィードバック

## コマンド

```bash
npm install
npx expo run:android      # Development Build を作って起動（実機推奨）
npx expo run:ios          # macOS + Xcode が必要
npm run typecheck         # tsc --noEmit
npx expo-doctor
```

- `npx expo lint` は現状 `eslint-config-expo@58` の peer 依存衝突で導入できていない（要対応）。
- カメラはシミュレータ/エミュレータでは確認しにくいので実機で確認する。

## 実装ルール

- 日付は必ず `toDateKey()` を通す。
- ファイルの絶対パス/URI を DB に保存しない。
- VisionCamera の `Image` / `Photo` は使い終わったら `dispose()` する。
- バックグラウンド中・別画面表示中はカメラの `isActive` を false にする。

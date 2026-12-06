// UI の見た目に使う外部素材(Kenney の UI 部品・枠・アイコン、Wesnoth のアイテム・物語の絵)。
// CSS から参照できるよう、読み込み後に CSS 変数(--ui-*)へ URL を入れる。
import { asset } from "./assets.ts";

const E = "assets/ext/";
/** CSS 変数名 → 画像 */
export const UI_VARS: Record<string, string> = {};

export function uiImages(): string[] {
  return Object.values(UI_VARS).map((p) => E + p);
}

export function applyUiVars() {
  const r = document.documentElement.style;
  for (const [k, p] of Object.entries(UI_VARS)) r.setProperty(`--ui-${k}`, `url("${asset(E + p)}")`);
}

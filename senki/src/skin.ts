// UI の見た目に使う外部素材(Kenney の UI 部品・枠・アイコン、Wesnoth のアイテム・物語の絵)。
// CSS から参照できるよう、読み込み後に CSS 変数(--ui-*)へ URL を入れる。
import { asset } from "./assets.ts";

const E = "assets/ext/";
/** CSS 変数名 → 画像 */
export const UI_VARS: Record<string, string> = {
  coin: "w/items/gold-coins-small.png",
  coins: "w/items/gold-coins-medium.png",
  gem: "w/items/ball-magenta.png",
  cost: "w/items/ball-blue.png",
  laurel: "w/misc/laurel.png",
  crown: "w/misc/leader-crown.png",
  "laurel-bronze": "w/misc/laurel-bronze.png",
  "badge-atk": "ui/badge-atk.png",
  "badge-hp": "ui/badge-hp.png",
  "badge-star": "ui/badge-star.png",
  "glow-fx": "fx/light_01.png",
  shadow: "fx/circle_05.png",
  "laurel-silver": "w/misc/laurel-silver.png",
  "frame-gold": "frame/029-gold.png",
  "frame-silver": "frame/029-silver.png",
  "frame-bronze": "frame/029-bronze.png",
  "frame-rose": "frame/029-rose.png",
  "frame-cream": "frame/014-cream.png",
  "frame2-gold": "frame/007-gold.png",
  "frame3-gold": "frame/011-gold.png",
  "frame3-dark": "frame/011-dark.png",
  btn: "ui/buttonLong_brown.png",
  "btn-down": "ui/buttonLong_brown_pressed.png",
  "btn-light": "ui/buttonLong_beige.png",
  "btn-light-down": "ui/buttonLong_beige_pressed.png",
  panel: "ui/panel_brown.png",
  "panel-light": "ui/panel_beigeLight.png",
  inset: "ui/panelInset_brown.png",
  "bar-l": "ui/barBack_horizontalLeft.png",
  "bar-m": "ui/barBack_horizontalMid.png",
  "bar-r": "ui/barBack_horizontalRight.png",
  "bary-m": "ui/barYellow_horizontalMid.png",
  "barg-m": "ui/barGreen_horizontalMid.png",
  "barr-m": "ui/barRed_horizontalMid.png",
  "barb-m": "ui/barBlue_horizontalBlue.png",
  cursor: "ui/cursorSword_gold.png",
  "ic-camp": "w/icons/crossed_sword_and_hammer.png",
  "ic-vs": "w/icons/shield_steel.png",
  "ic-deck": "w/icons/scroll_red.png",
  "ic-codex": "w/icons/book.png",
  "ic-menu": "icon/menuList.png",
  "ic-home": "icon/home.png",
  "ic-gear": "icon/gear.png",
  "ic-music-on": "icon/musicOn.png",
  "ic-music-off": "icon/musicOff.png",
  "ic-audio-on": "icon/audioOn.png",
  "ic-audio-off": "icon/audioOff.png",
  "ic-close": "icon/cross.png",
  "ic-help": "icon/question.png",
  "ic-back": "icon/return.png",
  "ic-lock": "icon/locked.png",
  "ic-star": "icon/star.png",
  "ic-trophy": "icon/trophy.png",
  "ic-prev": "icon/previous.png",
  "ic-next": "icon/next.png",
  "ic-check": "icon/checkmark.png",
  "ic-plus": "icon/plus.png",
  "ic-trash": "icon/trashcan.png",
  "ic-info": "icon/information.png",
  "ic-undo": "icon/rewind.png",
  "ic-warn": "icon/warning.png",
  leather: "assets/world/tex/brown_leather_diff.jpg",
  fabric: "assets/world/tex/fabric_leather_02_diff.jpg",
  wood: "assets/world/tex/dark_wood_diff.jpg",
  "art-castle": "art/landscape-castle.webp",
  "art-battle": "art/landscape-battlefield.webp",
  "art-hills": "art/landscape-hills-01.webp",
  "art-mountains": "art/landscape-mountains-02.webp",
  "art-desert": "art/landscape-desert.webp",
  "art-swamp": "art/swamp-01.webp",
  "art-lava": "art/landscape-lava.webp",
  "art-wesmere": "art/wesmere.webp",
  "art-plain": "art/landscape-plain.webp",
  "art-coast": "art/landscape-coast.webp",
  "art-bridge": "art/landscape-bridge_sun.webp",
  "art-title": "art/titlescreen.webp",
};

const full = (p: string) => (p.startsWith("assets/") ? p : E + p);

export function uiImages(): string[] {
  return Object.values(UI_VARS).map(full);
}

export function applyUiVars() {
  const r = document.documentElement.style;
  for (const [k, p] of Object.entries(UI_VARS)) r.setProperty(`--ui-${k}`, `url("${asset(full(p))}")`);
}

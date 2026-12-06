// 駒のバッジと浮かぶ数字。絵は外部素材(Kenney の UI・記号、Wesnoth の冠)を染めて重ね、数字だけ文字で書く。
import { img } from "./ext.ts";

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return [c, c.getContext("2d")!];
}

/** 画像を色で染めて描く(明るさ×色、透明度はそのまま)。 */
export function tinted(src: CanvasImageSource, w: number, h: number, color: string, mode: GlobalCompositeOperation = "multiply"): HTMLCanvasElement {
  const [c, g] = canvas(w, h);
  g.imageSmoothingQuality = "high";
  g.drawImage(src, 0, 0, w, h);
  g.globalCompositeOperation = mode;
  g.fillStyle = color;
  g.fillRect(0, 0, w, h);
  g.globalCompositeOperation = "destination-in";
  g.drawImage(src, 0, 0, w, h);
  return c;
}

/** 透明でない部分だけを切り出す(Wesnoth の小さな印用)。 */
function trim(im: HTMLImageElement, th = 8): HTMLCanvasElement {
  const [c, g] = canvas(im.width, im.height);
  g.drawImage(im, 0, 0);
  const d = g.getImageData(0, 0, im.width, im.height).data;
  let x0 = im.width, y0 = im.height, x1 = 0, y1 = 0;
  for (let y = 0; y < im.height; y++)
    for (let x = 0; x < im.width; x++)
      if (d[(y * im.width + x) * 4 + 3] > th) {
        x0 = Math.min(x0, x);
        y0 = Math.min(y0, y);
        x1 = Math.max(x1, x);
        y1 = Math.max(y1, y);
      }
  const [o, og] = canvas(x1 - x0 + 1, y1 - y0 + 1);
  og.drawImage(c, -x0, -y0);
  return o;
}

const trimCache = new Map<string, HTMLCanvasElement>();
function trimmed(p: string) {
  let c = trimCache.get(p);
  if (!c) {
    // Kenney の記号は明るさ=不透明度なので、重ね描きして塗りを不透明にする
    const t = trim(img(p), 40);
    const [o, g] = canvas(t.width, t.height);
    for (let i = 0; i < 4; i++) g.drawImage(t, 0, 0);
    trimCache.set(p, (c = o));
  }
  return c;
}

const HP_COL = { normal: "#46c85a", hurt: "#f0a92e", poison: "#a45be0", slow: "#6fd0f5", buff: "#46c85a" };

/** 数字入りのバッジ(攻撃=Kenney の丸ボタンを赤く、体力=Kenney のハートを緑に)。 */
export function badgeCanvas(kind: "atk" | "hp", value: number, state: "normal" | "hurt" | "poison" | "buff" | "slow" = "normal"): HTMLCanvasElement {
  const [c, g] = canvas(128, 128);
  if (kind === "atk") {
    const b = img("ui/buttonRound_beige.png");
    g.drawImage(tinted(b, 116, 116, "#fff6e4", "multiply"), 6, 4);
    g.drawImage(tinted(b, 104, 104, state === "buff" ? "#ff8a2a" : "#e0352b"), 12, 10);
  } else {
    const h = trimmed("fx/symbol_01.png");
    g.drawImage(tinted(h, 124, 112, "#fff8ea"), 2, 8);
    g.drawImage(tinted(h, 106, 96, HP_COL[state]), 11, 15);
  }
  g.fillStyle = "#fff";
  g.strokeStyle = "rgba(50,15,8,0.7)";
  g.lineWidth = 9;
  g.lineJoin = "round";
  g.font = `900 ${value >= 10 ? 54 : 64}px "Zen Maru Gothic", sans-serif`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.strokeText(String(value), 64, 66);
  g.fillText(String(value), 64, 66);
  return c;
}

/** 浮かび上がる数字(ダメージ・回復)。 */
export function popupCanvas(text: string, color: string): HTMLCanvasElement {
  const [c, g] = canvas(256, 128);
  g.font = `900 84px "Zen Maru Gothic", sans-serif`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.lineWidth = 14;
  g.strokeStyle = "rgba(30,10,5,0.85)";
  g.strokeText(text, 128, 66);
  g.fillStyle = color;
  g.fillText(text, 128, 66);
  return c;
}

/** 昇格済みの印(Kenney の星を金色に)。 */
export function starCanvas(): HTMLCanvasElement {
  const s = trimmed("fx/symbol_02.png");
  const [c, g] = canvas(128, 128);
  g.drawImage(tinted(s, 124, 120, "#fff4d8"), 2, 4);
  g.drawImage(tinted(s, 104, 100, "#ffc533"), 12, 14);
  return c;
}

/** 将の印(Wesnoth の leader-crown を拡大)。 */
export function crownCanvas(): HTMLCanvasElement {
  const t = trim(img("w/misc/leader-crown.png"));
  const k = Math.floor(120 / Math.max(t.width, t.height));
  const [c, g] = canvas(t.width * k + 8, t.height * k + 8);
  g.imageSmoothingEnabled = false;
  // 白い縁取り
  const white = tinted(t, t.width, t.height, "#fff8ea", "source-atop");
  for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, 1], [-1, 1], [1, -1]]) g.drawImage(white, 4 + dx * 3, 4 + dy * 3, t.width * k, t.height * k);
  g.drawImage(t, 4, 4, t.width * k, t.height * k);
  return c;
}

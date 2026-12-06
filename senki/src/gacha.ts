// 宝箱の絵(SVG)と、宝箱を開ける演出(ガチャ)。
import * as Snd from "./audio.ts";
import { cardHtml } from "./card.ts";
import { DEFS, FACTION_NAME, RARITY_NAME, type Rarity } from "./rules.ts";

export type ChestLook = "wood" | "silver" | "gold" | "faction" | "free";

const RLV: Record<Rarity, number> = { C: 0, R: 1, E: 2, L: 3 };
/** レア度ごとの光の色(C・R・E・L)。 */
const GLOW = ["#ffe9b8", "#8fd0ff", "#ffd34a", "#ff8be0"];
const SPARK: string[][] = [
  ["#fff6dc", "#ffd98a", "#ffc860"],
  ["#e6f6ff", "#8fd0ff", "#4f9cff", "#ffffff"],
  ["#fff6c0", "#ffd34a", "#ffae2a", "#ffffff"],
  ["#ff8bd0", "#ffd36b", "#8bffb4", "#7fc8ff", "#c48bff", "#ffffff"],
];

// ───────── 宝箱の絵 ─────────
const PAL: Record<ChestLook, { w1: string; w2: string; b1: string; b2: string; gem?: string }> = {
  wood: { w1: "#a86b36", w2: "#5e3618", b1: "#a9adb8", b2: "#4a4d57" },
  free: { w1: "#a86b36", w2: "#5e3618", b1: "#c9e8b0", b2: "#4f7a3a" },
  silver: { w1: "#4f6588", w2: "#1f2a42", b1: "#f4f8ff", b2: "#7d8aa0", gem: "#6fc4ff" },
  gold: { w1: "#9a2a30", w2: "#45100f", b1: "#fff0a8", b2: "#b07a1c", gem: "#ff4a5a" },
  faction: { w1: "#5e3486", w2: "#22103a", b1: "#fff0a8", b2: "#b07a1c", gem: "#c48bff" },
};

export function chestSvg(look: ChestLook, cls = ""): string {
  const p = PAL[look];
  const id = `cg-${look}`;
  const gem = p.gem
    ? `<circle cx="100" cy="56" r="9" fill="url(#${id}-gm)" stroke="url(#${id}-b)" stroke-width="3"/><circle cx="97" cy="53" r="2.6" fill="#fff" opacity=".85"/>`
    : "";
  return `<svg class="chest ch-${look} ${cls}" viewBox="0 0 200 190" aria-hidden="true">
  <defs>
    <linearGradient id="${id}-w" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${p.w1}"/><stop offset="1" stop-color="${p.w2}"/></linearGradient>
    <linearGradient id="${id}-b" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${p.b1}"/><stop offset=".55" stop-color="${p.b2}"/><stop offset="1" stop-color="${p.b1}"/></linearGradient>
    <radialGradient id="${id}-gm" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#fff"/><stop offset=".35" stop-color="${p.gem ?? "#fff"}"/><stop offset="1" stop-color="#1a0a14"/></radialGradient>
    <radialGradient id="${id}-in" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#fff"/><stop offset=".35" stop-color="var(--glow, #ffe9b8)"/><stop offset="1" stop-color="var(--glow, #ffe9b8)" stop-opacity="0"/></radialGradient>
    <clipPath id="${id}-lid"><path d="M26 92V66Q26 30 100 28Q174 30 174 66V92Z"/></clipPath>
  </defs>
  <ellipse class="shadow" cx="100" cy="174" rx="84" ry="12" fill="rgba(0,0,0,.5)"/>
  <g class="body">
    <rect x="28" y="90" width="144" height="80" rx="6" fill="url(#${id}-w)"/>
    <path d="M30 116H170M30 142H170" stroke="rgba(0,0,0,.28)" stroke-width="2"/>
    <path d="M30 118H170M30 144H170" stroke="rgba(255,255,255,.08)" stroke-width="1.5"/>
    <rect x="40" y="90" width="15" height="80" fill="url(#${id}-b)"/>
    <rect x="145" y="90" width="15" height="80" fill="url(#${id}-b)"/>
    <rect x="24" y="160" width="152" height="12" rx="4" fill="url(#${id}-b)"/>
    <g fill="${p.b2}"><circle cx="47.5" cy="104" r="2.6"/><circle cx="47.5" cy="150" r="2.6"/><circle cx="152.5" cy="104" r="2.6"/><circle cx="152.5" cy="150" r="2.6"/></g>
    <path d="M86 92H114V120Q114 132 100 138Q86 132 86 120Z" fill="url(#${id}-b)" stroke="rgba(0,0,0,.35)" stroke-width="1.5"/>
    <path d="M100 104a5 5 0 0 1 3 9l2 11h-10l2-11a5 5 0 0 1 3-9z" fill="#1a0e08"/>
  </g>
  <ellipse class="mouth" cx="100" cy="92" rx="76" ry="14" fill="url(#${id}-in)"/>
  <g class="lid">
    <path d="M26 92V66Q26 30 100 28Q174 30 174 66V92Z" fill="url(#${id}-w)"/>
    <g clip-path="url(#${id}-lid)">
      <rect x="40" y="20" width="15" height="80" fill="url(#${id}-b)"/>
      <rect x="145" y="20" width="15" height="80" fill="url(#${id}-b)"/>
      <path d="M26 58Q60 40 100 39Q140 40 174 58" stroke="rgba(0,0,0,.25)" stroke-width="2" fill="none"/>
      <path d="M40 40Q70 31 100 31" stroke="rgba(255,255,255,.35)" stroke-width="4" fill="none" stroke-linecap="round"/>
    </g>
    <rect x="24" y="82" width="152" height="11" rx="3" fill="url(#${id}-b)"/>
    <rect x="89" y="78" width="22" height="18" rx="3" fill="url(#${id}-b)" stroke="rgba(0,0,0,.35)" stroke-width="1.5"/>
    ${gem}
  </g>
  <rect class="seam" x="30" y="90.5" width="140" height="3" rx="1.5" fill="var(--glow, #ffe9b8)"/>
</svg>`;
}

/** 金貨と魂片の小さな絵。 */
export const coin = `<i class="coin" aria-hidden="true"></i>`;
export const gem = `<i class="gem" aria-hidden="true"></i>`;

// ───────── 粒子 ─────────
interface P {
  x: number; y: number; vx: number; vy: number;
  life: number; max: number; size: number; color: string;
  kind: 0 | 1 | 2 | 3; rot: number; vr: number; g: number; drag: number;
}

class FX {
  private c: CanvasRenderingContext2D;
  private ps: P[] = [];
  private raf = 0;
  ambient = "#ffcf7a";
  ambientRate = 0.25;
  constructor(private cv: HTMLCanvasElement) {
    this.c = cv.getContext("2d")!;
    this.resize();
    addEventListener("resize", this.resize);
    this.raf = requestAnimationFrame(this.loop);
  }
  private resize = () => {
    const d = Math.min(2, devicePixelRatio || 1);
    this.cv.width = innerWidth * d;
    this.cv.height = innerHeight * d;
    this.c.setTransform(d, 0, 0, d, 0, 0);
  };
  destroy() {
    cancelAnimationFrame(this.raf);
    removeEventListener("resize", this.resize);
  }
  burst(x: number, y: number, o: { n?: number; colors: string[]; speed?: number; life?: number; size?: number; kind?: 0 | 1 | 2; g?: number; drag?: number; spread?: number; dir?: number; r0?: number }) {
    const { n = 40, speed = 8, life = 60, size = 3, kind = 0, g = 0.12, drag = 0.96, spread = Math.PI * 2, dir = -Math.PI / 2, r0 = 0 } = o;
    for (let i = 0; i < n; i++) {
      const a = dir + (Math.random() - 0.5) * spread;
      const s = speed * (0.35 + Math.random() * 0.75);
      const l = life * (0.6 + Math.random() * 0.6);
      this.ps.push({
        x: x + Math.cos(a) * r0, y: y + Math.sin(a) * r0 * 1.3, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: l, max: l,
        size: size * (0.6 + Math.random() * 0.8), color: o.colors[(Math.random() * o.colors.length) | 0],
        kind, rot: Math.random() * 6.28, vr: (Math.random() - 0.5) * 0.3, g, drag,
      });
    }
  }
  ring(x: number, y: number, color: string, r = 220, life = 40, r0 = 10) {
    this.ps.push({ x, y, vx: 0, vy: 0, life, max: life, size: r, color, kind: 3, rot: r0, vr: 0, g: 0, drag: 1 });
  }
  /** 外から中心へ吸い込まれる光(溜め)。 */
  implode(x: number, y: number, colors: string[], n = 60, r = 260) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const rr = r * (0.5 + Math.random() * 0.6);
      const life = 30 + Math.random() * 30;
      this.ps.push({
        x: x + Math.cos(a) * rr, y: y + Math.sin(a) * rr, vx: (-Math.cos(a) * rr) / life, vy: (-Math.sin(a) * rr) / life,
        life, max: life, size: 2 + Math.random() * 2.5, color: colors[(Math.random() * colors.length) | 0], kind: 1, rot: 0, vr: 0, g: 0, drag: 1,
      });
    }
  }
  private loop = () => {
    this.raf = requestAnimationFrame(this.loop);
    const c = this.c;
    c.clearRect(0, 0, innerWidth, innerHeight);
    if (Math.random() < this.ambientRate) {
      const l = 160 + Math.random() * 160;
      this.ps.push({
        x: Math.random() * innerWidth, y: innerHeight + 10, vx: (Math.random() - 0.5) * 0.4, vy: -(0.5 + Math.random() * 1.1),
        life: l, max: l, size: 1 + Math.random() * 2, color: this.ambient, kind: 0, rot: 0, vr: 0, g: 0, drag: 1,
      });
    }
    const keep: P[] = [];
    for (const p of this.ps) {
      p.vx *= p.drag;
      p.vy = p.vy * p.drag + p.g;
      p.x += p.vx;
      p.y += p.vy;
      p.rot += p.vr;
      if (--p.life <= 0) continue;
      keep.push(p);
      const a = Math.min(1, p.life / p.max) ;
      if (p.kind === 2) {
        c.globalCompositeOperation = "source-over";
        c.globalAlpha = Math.min(1, a * 1.5);
        c.save();
        c.translate(p.x, p.y);
        c.rotate(p.rot);
        c.scale(1, Math.cos(p.rot * 3));
        c.fillStyle = p.color;
        c.fillRect(-p.size, -p.size / 2, p.size * 2, p.size);
        c.restore();
        continue;
      }
      c.globalCompositeOperation = "lighter";
      if (p.kind === 3) {
        const k = 1 - a;
        c.globalAlpha = a * 0.9;
        c.strokeStyle = p.color;
        c.lineWidth = 2 + 10 * a;
        c.beginPath();
        c.arc(p.x, p.y, p.rot + p.size * (1 - (1 - k) ** 3), 0, Math.PI * 2);
        c.stroke();
      } else if (p.kind === 1) {
        c.globalAlpha = a;
        c.strokeStyle = p.color;
        c.lineWidth = p.size;
        c.lineCap = "round";
        c.beginPath();
        c.moveTo(p.x, p.y);
        c.lineTo(p.x - p.vx * 3, p.y - p.vy * 3);
        c.stroke();
      } else {
        c.globalAlpha = a * 0.25;
        c.fillStyle = p.color;
        c.beginPath();
        c.arc(p.x, p.y, p.size * 3, 0, Math.PI * 2);
        c.fill();
        c.globalAlpha = a;
        c.beginPath();
        c.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        c.fill();
      }
    }
    c.globalAlpha = 1;
    c.globalCompositeOperation = "source-over";
    this.ps = keep;
  };
}

// ───────── 演出 ─────────
export interface Pull { t: string; isNew: boolean; sh: number }
export interface GachaOpts {
  look: ChestLook;
  title: string;
  sub?: string;
  pulls: Pull[];
  doneLabel: string;
  /** もう一度引く(買えるときだけ出す)。 */
  again?: { label: string; run: () => void };
  onClose: () => void;
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const center = (el: Element) => {
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
};

function backHtml(): string {
  return `<div class="back"><svg viewBox="0 0 100 140" aria-hidden="true">
    <rect x="9" y="9" width="82" height="122" rx="6" fill="none" stroke="currentColor" stroke-width="1.5" opacity=".7"/>
    <rect x="13" y="13" width="74" height="114" rx="4" fill="none" stroke="currentColor" stroke-width=".8" opacity=".5"/>
    <g transform="translate(50 64)" fill="currentColor">
      <path d="M0-26 22-16V2Q22 20 0 30Q-22 20-22 2V-16Z" opacity=".22"/>
      <path d="M0-26 22-16V2Q22 20 0 30Q-22 20-22 2V-16Z" fill="none" stroke="currentColor" stroke-width="2"/>
      <path d="M-15-17 15 17M15-17-15 17" stroke="currentColor" stroke-width="3.2" stroke-linecap="round"/>
      <circle r="5"/>
    </g>
    <text x="50" y="114" text-anchor="middle" fill="currentColor" font-size="10" font-weight="700" letter-spacing="3">盤上戦記</text>
    <path d="M9 22 22 9M78 9l13 13M9 118l13 13M78 131l13-13" stroke="currentColor" stroke-width="1.2" opacity=".7"/>
  </svg></div>`;
}

export async function playGacha(o: GachaOpts): Promise<void> {
  await Snd.unlockAudio();
  const n = o.pulls.length;
  const lv = o.pulls.map((p) => RLV[DEFS[p.t].rarity]);
  const best = Math.max(...lv);
  const ov = document.createElement("div");
  ov.className = `gacha ch-${o.look}`;
  ov.style.setProperty("--glow", GLOW[0]);
  ov.innerHTML = `<div class="g-bg"></div><div class="g-rays"></div><canvas class="g-fx"></canvas>
    <div class="g-title"><small>${o.sub ?? "宝箱"}</small><b>${o.title}</b></div>
    <div class="g-stage"><div class="g-pillar"></div><div class="g-chest">${chestSvg(o.look)}</div><div class="g-hint">タップして開ける <span class="g-taps">${"<i></i>".repeat(3)}</span></div></div>
    <div class="g-cards" style="--n:${n}">${o.pulls.map((p, i) => {
      const d = DEFS[p.t];
      return `<div class="gcard r-${d.rarity}" data-i="${i}" style="--i:${i}"><div class="aura"></div><div class="in">${backHtml()}<div class="front">${cardHtml(p.t)}</div></div>
        <div class="gtag">${p.isNew ? `<span class="new">NEW</span>` : ""}${p.sh ? `<span class="sh"><i class="gem"></i>+${p.sh}</span>` : ""}${!p.isNew && !p.sh ? `<span class="cp">所持 +1</span>` : ""}</div></div>`;
    }).join("")}</div>
    <div class="g-sum" hidden></div>
    <div class="g-bar"><button class="ghost g-skip">スキップ</button><button class="ghost g-all" hidden>すべてめくる</button><button class="ghost g-again" hidden></button><button class="big g-done" hidden>${o.doneLabel}</button></div>`;
  document.body.appendChild(ov);
  const q = <T extends Element = HTMLElement>(s: string) => ov.querySelector(s) as unknown as T;
  const fx = new FX(q<HTMLCanvasElement>(".g-fx"));
  const chestEl = q(".g-chest");
  const stage = q(".g-stage");
  let skip = false;
  let closed = false;
  const quake = (k = 1) => {
    ov.style.setProperty("--q", String(k));
    ov.classList.remove("quake");
    void ov.offsetWidth;
    ov.classList.add("quake");
  };
  const flash = (color = "#fff", k = 1) => {
    const f = document.createElement("div");
    f.className = "g-flash";
    f.style.background = color;
    f.style.setProperty("--k", String(k));
    ov.appendChild(f);
    setTimeout(() => f.remove(), 900);
  };
  const close = (fn: () => void) => {
    if (closed) return;
    closed = true;
    ov.classList.add("out");
    setTimeout(() => {
      fx.destroy();
      ov.remove();
      fn();
    }, 260);
  };

  q(".g-skip").addEventListener("click", () => {
    skip = true;
    Snd.tick("click");
    tapResolve?.();
  });

  // ① 箱が落ちてくる
  await sleep(120);
  chestEl.classList.add("drop");
  Snd.whoosh(0.15, false);
  await sleep(520);
  const cc = () => center(chestEl);
  {
    const { x, y } = cc();
    const h = chestEl.getBoundingClientRect().height;
    Snd.boom(0.55, 70);
    fx.burst(x, y + h * 0.42, { n: 34, colors: ["#c9a77a", "#8a6a48", "#e6d2b0"], speed: 5, life: 40, size: 3, g: 0.05, drag: 0.92, spread: Math.PI * 0.9, dir: -Math.PI / 2 });
    quake(0.6);
  }

  // ② 3 回たたいて開ける。光の色でレア度をほのめかす
  let tapResolve: (() => void) | null = null;
  let shown = 0;
  if (!skip) {
    await sleep(250);
    stage.classList.add("ready");
    chestEl.addEventListener("click", () => tapResolve?.());
    for (let k = 1; k <= 3 && !skip; k++) {
      await new Promise<void>((r) => (tapResolve = r));
      tapResolve = null;
      if (skip) break;
      const lvNow = k === 1 ? 0 : Math.min(best, k - 1);
      const up = lvNow > shown;
      shown = lvNow;
      ov.style.setProperty("--glow", GLOW[lvNow]);
      stage.dataset.tap = String(k);
      ov.querySelectorAll(".g-taps i")[k - 1]?.classList.add("on");
      chestEl.classList.remove("hit");
      void chestEl.offsetWidth;
      chestEl.classList.add("hit");
      const { x, y } = cc();
      const w = chestEl.getBoundingClientRect().width;
      fx.burst(x, y - w * 0.02, { n: 14 + k * 10, colors: SPARK[lvNow], speed: 4 + k * 1.6, life: 34, size: 2, kind: 1, g: 0.08, spread: Math.PI * 0.8 });
      Snd.boom(0.25 + k * 0.08, 110 + k * 20);
      Snd.chime(lvNow, 0.1 + k * 0.03);
      quake(0.3 + k * 0.2);
      if (up) {
        fx.ring(x, y, GLOW[lvNow], 160, 34);
        flash(GLOW[lvNow], 0.35);
        Snd.sfx("magic", 0.5, 1 + lvNow * 0.1);
      }
    }
  }
  stage.classList.remove("ready");

  // ③ 開く。レジェンドは最後に虹色へ変わる
  if (!skip && best === 3) {
    ov.classList.add("charge");
    Snd.riser(0.9);
    const { x, y } = cc();
    fx.implode(x, y, SPARK[3], 90, 320);
    await sleep(900);
    ov.classList.remove("charge");
  }
  ov.style.setProperty("--glow", GLOW[best]);
  ov.classList.add("opened", `lv-${best}`);
  fx.ambient = GLOW[best];
  fx.ambientRate = 0.35 + best * 0.15;
  {
    const { x, y } = cc();
    flash("#fff", best >= 2 ? 1 : 0.7);
    quake(1 + best * 0.3);
    Snd.sfx("chest", 0.9);
    Snd.boom(0.7, 60);
    Snd.chime(best, 0.22);
    if (best >= 2) Snd.sfx("fanfare", 0.7);
    fx.burst(x, y, { n: 80 + best * 40, colors: SPARK[best], speed: 13, life: 70, size: 3, kind: 1, g: 0.1, drag: 0.95 });
    fx.burst(x, y, { n: 40, colors: SPARK[best], speed: 7, life: 90, size: 3, kind: 0, g: -0.02, drag: 0.97 });
    fx.ring(x, y, GLOW[best], 360, 45);
    if (best === 3) fx.burst(x, y, { n: 120, colors: SPARK[3], speed: 14, life: 140, size: 5, kind: 2, g: 0.18, drag: 0.97 });
  }
  await sleep(skip ? 200 : 750);

  // ④ カードが箱から飛び出す
  const cards = [...ov.querySelectorAll<HTMLElement>(".gcard")];
  const from = cc();
  ov.classList.add("dealt");
  for (const el of cards) {
    const c = center(el);
    el.style.setProperty("--dx", `${from.x - c.x}px`);
    el.style.setProperty("--dy", `${from.y - c.y}px`);
  }
  void ov.offsetWidth;
  ov.classList.add("dealing");
  for (let i = 0; i < n; i++) {
    setTimeout(() => {
      cards[i].classList.add("in-place");
      if (!skip) Snd.whoosh(0.14 + lv[i] * 0.04);
      const c = center(cards[i]);
      setTimeout(() => fx.burst(c.x, c.y, { n: 10 + lv[i] * 8, colors: SPARK[lv[i]], speed: 3, life: 30, size: 2, g: 0 }), 420);
    }, skip ? 0 : i * 120);
  }
  await sleep(skip ? 450 : n * 120 + 500);

  // ⑤ めくる
  let left = n;
  let busy = false;
  const btnAll = q(".g-all");
  const finish = () => {
    q(".g-skip").hidden = true;
    btnAll.hidden = true;
    const fresh = o.pulls.filter((p) => p.isNew).length;
    const sh = o.pulls.reduce((s, p) => s + p.sh, 0);
    const sum = q(".g-sum");
    sum.innerHTML = `${fresh ? `<span class="new">NEW ×${fresh}</span>` : ""}${sh ? `<span class="sh"><i class="gem"></i>+${sh}</span>` : ""}<span>${n} 枚を手に入れた</span>`;
    sum.hidden = false;
    q(".g-done").hidden = false;
    if (o.again) {
      const a = q(".g-again");
      a.innerHTML = o.again.label;
      a.hidden = false;
    }
  };
  const reveal = (i: number, quiet = false) => {
    const el = cards[i];
    if (el.classList.contains("on")) return;
    el.classList.add("on");
    const c = center(el);
    if (!quiet) {
      const half = el.getBoundingClientRect().width / 2;
      fx.burst(c.x, c.y, { n: 18 + lv[i] * 16, colors: SPARK[lv[i]], speed: 5 + lv[i] * 2, life: 40, size: 2.5, kind: 1, g: 0.06, r0: half * 0.9 });
      if (lv[i] >= 1) fx.ring(c.x, c.y, GLOW[lv[i]], 60 + lv[i] * 25, 28, half * 1.1);
      Snd.whoosh(0.12);
      Snd.chime(lv[i], 0.08 + lv[i] * 0.03);
    }
    if (--left === 0) finish();
  };

  /** エピック以上は画面中央で大きくめくる。 */
  const spotlight = async (i: number) => {
    const p = o.pulls[i];
    const d = DEFS[p.t];
    const L = lv[i];
    const sp = document.createElement("div");
    sp.className = `g-spot lv-${L}`;
    sp.innerHTML = `<div class="sp-dim"></div><div class="sp-rays"></div>
      <div class="sp-card"><div class="gcard big r-${d.rarity}"><div class="aura"></div><div class="in">${backHtml()}<div class="front">${cardHtml(p.t)}</div></div></div>${p.isNew ? `<div class="sp-new">NEW</div>` : ""}</div>
      <div class="sp-banner"><b>${RARITY_NAME[d.rarity]}</b><span>${d.name}<small>${FACTION_NAME[d.faction]} ・ Lv${d.level}</small></span></div>
      <small class="sp-next">タップして次へ</small>`;
    ov.appendChild(sp);
    const big = sp.querySelector(".gcard") as HTMLElement;
    await sleep(60);
    sp.classList.add("show");
    const c = center(big);
    Snd.riser(0.75, 0.13);
    fx.implode(c.x, c.y, SPARK[L], 50 + L * 30, Math.max(300, innerWidth * 0.4));
    big.classList.add("charging");
    await sleep(800);
    big.classList.remove("charging");
    big.classList.add("on");
    sp.classList.add("revealed");
    flash("#fff", 0.9);
    quake(1.2);
    Snd.boom(0.6, 70);
    Snd.chime(L, 0.24);
    Snd.sfx(L === 3 ? "fanfare" : "holy", 0.8);
    const half = big.getBoundingClientRect().width / 2;
    fx.burst(c.x, c.y, { n: 120, colors: SPARK[L], speed: 15, life: 70, size: 3, kind: 1, g: 0.08, r0: half });
    fx.ring(c.x, c.y, GLOW[L], 380, 45, half * 1.2);
    setTimeout(() => fx.ring(c.x, c.y, "#ffffff", 280, 35, half * 1.1), 120);
    if (L === 3) {
      fx.burst(c.x, c.y - 40, { n: 160, colors: SPARK[3], speed: 16, life: 180, size: 5, kind: 2, g: 0.2, drag: 0.975 });
      setTimeout(() => fx.burst(innerWidth * 0.15, innerHeight, { n: 70, colors: SPARK[3], speed: 18, life: 160, size: 5, kind: 2, g: 0.22, dir: -Math.PI / 2.6, spread: 0.7 }), 250);
      setTimeout(() => fx.burst(innerWidth * 0.85, innerHeight, { n: 70, colors: SPARK[3], speed: 18, life: 160, size: 5, kind: 2, g: 0.22, dir: -Math.PI + Math.PI / 2.6, spread: 0.7 }), 250);
    }
    await new Promise<void>((r) => {
      let done = false;
      const end = () => {
        if (done) return;
        done = true;
        r();
      };
      setTimeout(() => sp.addEventListener("click", end), 350);
      setTimeout(end, auto ? 2300 : 60000);
    });
    sp.classList.add("leave");
    await sleep(240);
    sp.remove();
    reveal(i, true);
    const cc2 = center(cards[i]);
    fx.burst(cc2.x, cc2.y, { n: 30, colors: SPARK[L], speed: 5, life: 40, size: 2.5, kind: 1, g: 0.05, r0: cards[i].getBoundingClientRect().width / 2 });
  };

  let auto = false;
  const tapCard = async (i: number) => {
    if (busy || cards[i].classList.contains("on")) return;
    if (lv[i] >= 2 && !skip) {
      busy = true;
      await spotlight(i);
      busy = false;
    } else reveal(i);
  };
  cards.forEach((el, i) => el.addEventListener("click", () => void tapCard(i)));

  const revealAll = async () => {
    auto = true;
    btnAll.hidden = true;
    for (let i = 0; i < n; i++) {
      if (closed) return;
      while (busy) await sleep(60);
      if (cards[i].classList.contains("on")) continue;
      await tapCard(i);
      await sleep(skip ? 40 : lv[i] >= 2 ? 200 : 170);
    }
  };
  q(".g-skip").addEventListener("click", () => {
    if (ov.classList.contains("dealt")) {
      skip = true;
      for (let i = 0; i < n; i++) if (!cards[i].classList.contains("on") && !busy) reveal(i, i < n - 1);
    }
  });
  btnAll.addEventListener("click", () => {
    Snd.tick("click");
    void revealAll();
  });
  if (skip) {
    for (let i = 0; i < n; i++) reveal(i, true);
  } else btnAll.hidden = false;

  q(".g-done").addEventListener("click", () => {
    Snd.tick("click");
    close(o.onClose);
  });
  q(".g-again").addEventListener("click", () => {
    Snd.tick("click");
    close(() => o.again!.run());
  });
}

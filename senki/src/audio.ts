// 効果音と BGM。効果音は Web Audio、BGM は <audio> でループ再生しフェードで切り替える。音はすべて外部素材(Wesnoth・Kenney)。
import cards from "./cards.json";
import { asset } from "./assets.ts";

const manifest = { sfx: cards.sfx as string[] };
/** Kenney(UI・RPG 効果音)と Wesnoth(UI 音)の効果音。名前は "x:" を付けて鳴らす。 */
const EXT_SFX = [
  "ui_click", "ui_select", "ui_hover", "ui_deny", "ui_confirm", "ui_open", "ui_close", "ui_glass", "ui_drop", "ui_bong", "place", "coins", "coins2",
  "card_flip", "card_deal", "book_open", "latch", "creak", "thud", "chop", "chest_open", "holy_big", "missile", "windup", "bell", "gamestart", "expand",
  "select_unit", "w_button", "timer",
];

let ctx: AudioContext | null = null;
let sfxGain: GainNode | null = null;
const buffers = new Map<string, AudioBuffer>();
let music: HTMLAudioElement | null = null;
let musicName = "";
const prefs = loadPrefs();

function loadPrefs(): { music: boolean; sfx: boolean } {
  try {
    return { music: true, sfx: true, ...JSON.parse(localStorage.getItem("senki-audio") || "{}") };
  } catch {
    return { music: true, sfx: true };
  }
}
function savePrefs() {
  try {
    localStorage.setItem("senki-audio", JSON.stringify(prefs));
  } catch {
    /* 保存できなくても続行 */
  }
}

export const audioPrefs = prefs;

/** 最初のクリックで呼ぶ(ブラウザの自動再生制限のため)。 */
export async function unlockAudio() {
  if (ctx) {
    if (ctx.state === "suspended") await ctx.resume();
    return;
  }
  ctx = new AudioContext();
  sfxGain = ctx.createGain();
  sfxGain.gain.value = 0.7;
  sfxGain.connect(ctx.destination);
  const list = [...manifest.sfx.map((n) => [n, `assets/sfx/${n}.mp3`]), ...EXT_SFX.map((n) => ["x:" + n, `assets/ext/sfx/${n}.mp3`])];
  await Promise.all(
    list.map(async ([n, path]) => {
      try {
        const res = await fetch(asset(path));
        buffers.set(n, await ctx!.decodeAudioData(await res.arrayBuffer()));
      } catch {
        /* 音が読めなくてもゲームは続ける */
      }
    }),
  );
}

export function sfx(name: string, vol = 1, rate = 1) {
  if (!ctx || !sfxGain || !prefs.sfx) return;
  const b = buffers.get(name);
  if (!b) return;
  const src = ctx.createBufferSource();
  src.buffer = b;
  src.playbackRate.value = rate * (0.96 + Math.random() * 0.08);
  const g = ctx.createGain();
  g.gain.value = vol;
  src.connect(g).connect(sfxGain);
  src.start();
}

/** UI と駒の短い音(Kenney の効果音)。 */
export function tick(kind: "click" | "place" | "hover" | "deny" = "click") {
  const [n, v] = ({ click: ["ui_click", 0.6], place: ["place", 0.9], hover: ["ui_hover", 0.25], deny: ["ui_deny", 0.5] } as const)[kind];
  sfx("x:" + n, v);
}

export function playMusic(name: string, loop = true) {
  if (musicName === name && music && !music.paused) return;
  musicName = name;
  const old = music;
  if (old) fade(old, 0, 700).then(() => old.pause());
  if (!prefs.music) {
    music = null;
    return;
  }
  const a = new Audio(`assets/music/${name}.mp3`);
  a.loop = loop;
  a.volume = 0;
  music = a;
  a.play().then(() => fade(a, 0.38, 1200)).catch(() => {});
}

function fade(a: HTMLAudioElement, to: number, ms: number) {
  return new Promise<void>((res) => {
    const from = a.volume;
    const t0 = performance.now();
    const stepF = () => {
      const k = Math.min(1, (performance.now() - t0) / ms);
      a.volume = from + (to - from) * k;
      if (k < 1) requestAnimationFrame(stepF);
      else res();
    };
    stepF();
  });
}

export function setMusic(on: boolean) {
  prefs.music = on;
  savePrefs();
  if (!on && music) {
    const m = music;
    fade(m, 0, 400).then(() => m.pause());
    music = null;
  } else if (on && musicName) {
    const n = musicName;
    musicName = "";
    playMusic(n);
  }
}

export function setSfx(on: boolean) {
  prefs.sfx = on;
  savePrefs();
}

// ───────── 宝箱の演出用に合成する音 ─────────
/** きらめく音。level(0〜3)が高いほど華やか(Kenney の鈴・Wesnoth の鐘と聖なる響き)。 */
export function chime(level: number, vol = 0.18) {
  const k = Math.min(1, vol / 0.18);
  if (level <= 0) sfx("x:ui_glass", 0.7 * k, 1.1);
  else if (level === 1) sfx("x:ui_confirm", 0.8 * k);
  else if (level === 2) sfx("x:bell", 0.6 * k, 1.1);
  else {
    sfx("x:holy_big", 0.8 * k);
    sfx("x:bell", 0.5 * k, 1.3);
  }
}

/** カードが飛ぶ音(Kenney の布の音)。 */
export function whoosh(vol = 0.22, up = true) {
  sfx(up ? "x:card_deal" : "x:card_flip", Math.min(1, vol * 3.5), up ? 1.15 : 1);
}

/** 溜めの音(Wesnoth の巻き上げ音)。 */
export function riser(sec = 0.9, vol = 0.16) {
  sfx("x:windup", Math.min(1, vol * 5), Math.max(0.7, Math.min(1.4, 1.2 / sec)));
}

/** 低い衝撃音(箱が着地する・弾ける)。 */
export function boom(vol = 0.5, f = 90) {
  sfx("x:thud", Math.min(1, vol * 1.6), Math.max(0.6, Math.min(1.5, f / 90)));
}

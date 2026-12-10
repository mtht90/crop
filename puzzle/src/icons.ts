// アイコン(game-icons.net CC BY 3.0 / Kenney CC0。public/icons/CREDITS.md 参照)
const BASE = import.meta.env.BASE_URL;
const u = (n: string) => `${BASE}icons/${n}.svg`;

function img(src: string) {
  const i = new Image();
  i.src = src;
  return i;
}

export const ICONS = {
  pause: u('pause'),
  stopwatch: u('stopwatch'),
  coins: u('two-coins'),
  speaker: u('speaker'),
  speakerOff: u('speaker-off'),
  present: u('present'),
  trophy: u('trophy'),
  upgrade: u('upgrade'),
  scroll: u('scroll-unfurled'),
  bombIcon: u('unlit-bomb'),
  star: u('star-formation'),
  clockBoost: u('stopwatch'),
  fire: u('fire-ring'),
  img: {
    bomb: img(u('unlit-bomb')),
    star: img(u('star-formation')),
  },
};

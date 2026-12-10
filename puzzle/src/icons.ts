// アイコン(game-icons.net CC BY 3.0 / Kenney CC0。public/icons/CREDITS.md 参照)
const BASE = import.meta.env.BASE_URL;
const u = (n: string) => `${BASE}icons/${n}.svg`;
const ui = (n: string) => `${BASE}ui/${n}.png`;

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
  crown: u('crown'),
  upgrade: u('upgrade'),
  scroll: u('scroll-unfurled'),
  house: u('house'),
  person: u('person'),
  bombIcon: u('unlit-bomb'),
  star: u('star-formation'),
  play: ui('icon_play'),
  repeat: ui('icon_repeat'),
  ui: {
    star: ui('star'),
    starEmpty: ui('star_empty'),
    check: ui('check'),
    checked: ui('checked'),
  },
  img: {
    bomb: img(u('unlit-bomb')),
    star: img(u('star-formation')),
  },
};

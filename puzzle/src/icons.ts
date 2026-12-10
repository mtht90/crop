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
  crown: u('crown'),
  upgrade: u('upgrade'),
  scroll: u('scroll-unfurled'),
  house: u('house'),
  person: u('person'),
  bombIcon: u('unlit-bomb'),
  star: u('star-formation'),
  repeat: u('clockwise-rotation'),
  img: {
    bomb: img(u('unlit-bomb')),
    star: img(u('star-formation')),
  },
};

/** 星(結果・キャラのレベル表示用の単純な図形) */
export const starSvg = (on: boolean, cls = '') =>
  `<svg class="st ${on ? 'on' : ''} ${cls}" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1.8l3.1 6.6 7.2.9-5.3 5 1.4 7.1L12 17.9l-6.4 3.5 1.4-7.1-5.3-5 7.2-.9z"/></svg>`;

/** 再生の三角(単純な図形) */
export const playSvg = `<svg class="tri" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15c0 .8.9 1.3 1.6.8l11.3-7.5c.6-.4.6-1.2 0-1.6L8.6 3.7C7.9 3.2 7 3.7 7 4.5z"/></svg>`;

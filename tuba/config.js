// 運指とキー割り当て。ほかの楽器の運指にしたいときはここを直す。
'use strict';

// 左手のキー。キーボードの左から順(小指・薬指・中指・人差し指)
const KEYS = [
  { code: 'KeyA', key: 'A' },
  { code: 'KeyS', key: 'S' },
  { code: 'KeyD', key: 'D' },
  { code: 'KeyF', key: 'F' },
];

// ピストン 1〜4番。押すと下がる半音数
const VALVES = [2, 1, 3, 5];

// 息を強めると上がっていく開放音。up = 基音から上がる半音数(B♭管なら基音は B♭0)
// 7倍音は音程が低くて実際の演奏でもほぼ使わないので入れていない
const OPENS = [
  { up: 12, main: true }, // B♭
  { up: 19 }, //             F
  { up: 24, main: true }, // B♭
  { up: 28, sub: true }, //  D
  { up: 31 }, //             F
  { up: 36, main: true }, // B♭
  { up: 40, sub: true }, //  D
  { up: 43 }, //             F
  { up: 48, main: true }, // B♭
];

// 管の調。base = 基音(MIDI 番号)
const TUBES = [
  { id: 'Bb', name: 'B♭管', base: 22 },
  { id: 'C', name: 'C管', base: 24 },
  { id: 'Eb', name: 'E♭管', base: 27 },
  { id: 'F', name: 'F管', base: 29 },
];

// 運指表に出す指使い。添字 = 下げる半音数
const COMBOS = ['', '2', '1', '12', '23', '4', '24', '14', '124', '234', '134', '1234'];

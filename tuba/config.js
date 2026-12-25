// 運指とキー割り当て。ほかの楽器の運指にしたいときはここを直す。
'use strict';

// 右手: ピストン。down = 押すと下がる半音数
const VALVES = [
  { code: 'KeyJ', key: 'J', no: 1, finger: '人差し指', down: 2 },
  { code: 'KeyK', key: 'K', no: 2, finger: '中指', down: 1 },
  { code: 'KeyL', key: 'L', no: 3, finger: '薬指', down: 3 },
  { code: 'Semicolon', key: ';', no: 4, finger: '小指', down: 5 },
];

// 左手: 倍音(実際のチューバでは唇と息で選ぶ高さ)。up = 基音から上がる半音数
// 7倍音は音程が低くて実際の演奏でもほぼ使わないので入れていない
const PARTIALS = [
  { code: 'KeyQ', key: 'Q', row: 0, up: 36 },
  { code: 'KeyW', key: 'W', row: 0, up: 38 },
  { code: 'KeyE', key: 'E', row: 0, up: 40 },
  { code: 'KeyR', key: 'R', row: 0, up: 43 },
  { code: 'KeyA', key: 'A', row: 1, up: 12 },
  { code: 'KeyS', key: 'S', row: 1, up: 19 },
  { code: 'KeyD', key: 'D', row: 1, up: 24 },
  { code: 'KeyF', key: 'F', row: 1, up: 28 },
  { code: 'KeyG', key: 'G', row: 1, up: 31 },
  { code: 'KeyZ', key: 'Z', row: 2, up: 0 },
];

// 管の調。base = 何も押さないときの基音(MIDI 番号)
const TUBES = [
  { id: 'Bb', name: 'B♭管', base: 22 },
  { id: 'C', name: 'C管', base: 24 },
  { id: 'Eb', name: 'E♭管', base: 27 },
  { id: 'F', name: 'F管', base: 29 },
];

// 運指表に出す指使い。添字 = 下げる半音数
const COMBOS = ['', '2', '1', '12', '23', '4', '24', '14', '124', '234', '134', '1234'];

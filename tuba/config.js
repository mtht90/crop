// 運指とキー割り当て。ほかの楽器の運指にしたいときはここを直す。
'use strict';

// 右手: ピストン。down = 押すと下がる半音数
const VALVES = [
  { code: 'KeyJ', key: 'J', no: 1, finger: '人差し指', down: 2 },
  { code: 'KeyK', key: 'K', no: 2, finger: '中指', down: 1 },
  { code: 'KeyL', key: 'L', no: 3, finger: '薬指', down: 3 },
  { code: 'Semicolon', key: ';', no: 4, finger: '小指', down: 5 },
];

// 左手: 横(col)がオクターブ、縦(row)がどの開放音か。up = 基音から上がる半音数(B♭管なら基音は B♭0)
// 真ん中の段が B♭、上の段がその上の F。下の段の D は、実物で「ド=1番」「レ=開放」になる中音域のためのもの
const BLOWS = [
  { code: 'KeyQ', key: 'Q', row: 0, col: 0, up: 19 },
  { code: 'KeyW', key: 'W', row: 0, col: 1, up: 31 },
  { code: 'KeyE', key: 'E', row: 0, col: 2, up: 43 },
  { code: 'KeyR', key: 'R', row: 0, col: 3, up: 55 },
  { code: 'KeyA', key: 'A', row: 1, col: 0, up: 12 },
  { code: 'KeyS', key: 'S', row: 1, col: 1, up: 24 },
  { code: 'KeyD', key: 'D', row: 1, col: 2, up: 36 },
  { code: 'KeyF', key: 'F', row: 1, col: 3, up: 48 },
  { code: 'KeyX', key: 'X', row: 2, col: 1, up: 28 },
  { code: 'KeyC', key: 'C', row: 2, col: 2, up: 40 },
];

// 息をキーで動かすとき(左手)。by = 段の数、oct = オクターブの数
const AIR_KEYS = [
  { code: 'KeyS', key: 'S', by: 0, oct: -1, label: '1オクターブ弱く' },
  { code: 'KeyD', key: 'D', by: -1, oct: 0, label: '弱く' },
  { code: 'KeyF', key: 'F', by: 1, oct: 0, label: '強く' },
  { code: 'KeyG', key: 'G', by: 0, oct: 1, label: '1オクターブ強く' },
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

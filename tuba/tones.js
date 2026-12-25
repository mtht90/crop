// 音色。ここに1件足すと画面のボタンも増える(数字キー 1〜9 が上から順に対応)。
'use strict';
// harm    倍音の強さ(1倍音から順に)
// gain    音量の調整
// cut     明るさ。低域フィルターの位置を「音の高さの何倍か」で書く
// open    吹き始めにフィルターが閉じている割合(小さいほど「ファッ」と開く)
// attack / release  立ち上がり・消え際(秒。小さいほど速い)
// decay   書くと弦や鍵盤のように減衰する音になる(秒)
// vib     ビブラートの深さ(セント)
// breath  息の音の量
// detune  2本目の音のずれ(セント)
const TONES = [
  { id: 'tuba', name: 'チューバ', harm: [1, .85, .6, .38, .22, .13, .08, .05, .03, .02], gain: .8, cut: 6, open: .3, attack: .022, release: .05, vib: 3, breath: .02, detune: 3 },
  { id: 'euph', name: 'ユーフォニアム', harm: [.8, 1, .75, .5, .32, .2, .13, .08, .05, .03], gain: .75, cut: 7, open: .35, attack: .018, release: .05, vib: 12, breath: .015, detune: 4 },
  { id: 'trombone', name: 'トロンボーン', harm: [.5, .8, 1, .9, .75, .6, .48, .36, .27, .2, .15, .11, .08, .06, .04, .03], gain: .95, cut: 9, open: .25, attack: .014, release: .04, vib: 5, breath: .012, detune: 3 },
  { id: 'horn', name: 'ホルン', harm: [1, .7, .42, .2, .1, .05, .03], gain: .9, cut: 4.5, open: .4, attack: .03, release: .08, vib: 2, breath: .015, detune: 5 },
  { id: 'clarinet', name: 'クラリネット', harm: [1, .04, .7, .05, .42, .06, .24, .06, .13, .05, .07, .03, .04], gain: .75, cut: 9, open: .6, attack: .02, release: .035, vib: 2, breath: .02, detune: 0 },
  { id: 'organ', name: 'オルガン', harm: [1, .8, .5, .6, 0, .3, 0, .4, 0, 0, 0, .15, 0, 0, 0, .15], gain: .7, cut: 20, open: 1, attack: .005, release: .02, vib: 6, breath: 0, detune: 0 },
  { id: 'bass', name: 'ベース', harm: [1, .7, .45, .35, .22, .16, .1, .08, .05, .04], gain: 1, cut: 9, open: 1, attack: .003, release: .05, decay: .9, vib: 0, breath: 0, detune: 0 },
  { id: 'synth', name: 'シンセ', harm: Array.from({ length: 30 }, (_, i) => 1 / (i + 1)), gain: .8, cut: 10, open: .2, attack: .006, release: .09, vib: 4, breath: 0, detune: 14 },
];

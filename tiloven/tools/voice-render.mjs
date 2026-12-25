// node tools/voice-render.mjs 出力先 "文" [voice] [rate]  → 出力先.wav と 出力先.png
import { writeFileSync } from 'node:fs'; import { synthDetailed, toWav } from '../engine/voice.js'; import { spectrogram } from './voice-lib.mjs';
const [out, text, voice = 'low', rate = '1'] = process.argv.slice(2);
if (!text) { console.error('使い方: node tools/voice-render.mjs 出力先 "文" [low|high|child] [速さ]'); process.exit(1); }
const t = performance.now(), r = synthDetailed(text, { voice, rate: +rate }), ms = performance.now() - t;
writeFileSync(out + '.wav', toWav(r.samples, r.sampleRate)); writeFileSync(out + '.png', spectrogram(r.samples, r.sampleRate, { marks: r.segments.map(g => g.t0) }));
let peak = 0; for (const x of r.samples) peak = Math.max(peak, Math.abs(x));
console.log(`${r.duration.toFixed(2)}秒 合成${ms.toFixed(0)}ms(実時間の${(r.duration * 1000 / ms).toFixed(0)}倍) 山${peak.toFixed(2)}\n` + r.segments.map(g => g.p + (g.long ? 'ː' : '')).join(' '));

import { parseMidi } from './midi.ts';
import { decodeXml, parseMusicXml, unpackMxl } from './musicxml.ts';
import { type Song, SongError } from './types.ts';

/** 拡張子ではなく中身で見分ける */
export function parseSong(bytes: Uint8Array, fileName: string): Song {
  const title = fileName.replace(/\.[^.]+$/, '');
  const head = String.fromCharCode(...bytes.subarray(0, 4));
  if (head === 'MThd' || head === 'RIFF' && String.fromCharCode(...bytes.subarray(8, 12)) === 'RMID') return parseMidi(bytes, title);
  if (head.startsWith('PK')) return parseMusicXml(decodeXml(unpackMxl(bytes)), title);
  const start = decodeXml(bytes.subarray(0, 4000));
  if (/<(\?xml|!DOCTYPE|score-)/i.test(start)) return parseMusicXml(decodeXml(bytes), title);
  if (/\.(mp3|wav|m4a|aac|ogg|flac)$/i.test(fileName)) {
    throw new SongError('録音した音のファイル(MP3 など)は演奏できません。MIDI か MusicXML を選んでください。');
  }
  if (/\.(pdf|png|jpe?g|heic)$/i.test(fileName)) {
    throw new SongError('楽譜の画像や PDF は読めません。MIDI か MusicXML を選んでください。');
  }
  if (/\.msc[zx]$/i.test(fileName)) {
    throw new SongError('MuseScore のファイルは、MuseScore の「エクスポート」で MusicXML か MIDI に書き出してください。');
  }
  throw new SongError('対応していないファイルです。MIDI(.mid)か MusicXML(.musicxml / .mxl)を選んでください。');
}

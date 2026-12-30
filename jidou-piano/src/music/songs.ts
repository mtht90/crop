// 楽譜はすべて Mutopia Project のパブリックドメイン版
import arabesque from '../songs/arabesque.mid?inline';
import clair from '../songs/clair.mid?inline';
import elise from '../songs/elise.mid?inline';
import entertainer from '../songs/entertainer.mid?inline';
import fantaisie from '../songs/fantaisie.mid?inline';
import gymnopedie from '../songs/gymnopedie.mid?inline';
import koinu from '../songs/koinu.mid?inline';
import turca from '../songs/turca.mid?inline';
import { parseMidi } from './midi.ts';
import type { Song } from './types.ts';

export interface Sample { id: string; title: string; composer: string; length: string; pedal: boolean; data: string }

export const SAMPLES: Sample[] = [
  { id: 'turca', title: 'トルコ行進曲', composer: 'モーツァルト', length: '4:15', pedal: false, data: turca },
  { id: 'elise', title: 'エリーゼのために', composer: 'ベートーヴェン', length: '2:10', pedal: true, data: elise },
  { id: 'clair', title: '月の光', composer: 'ドビュッシー', length: '5:22', pedal: true, data: clair },
  { id: 'koinu', title: '子犬のワルツ', composer: 'ショパン', length: '1:30', pedal: false, data: koinu },
  { id: 'fantaisie', title: '幻想即興曲', composer: 'ショパン', length: '4:14', pedal: false, data: fantaisie },
  { id: 'gymnopedie', title: 'ジムノペディ 第1番', composer: 'サティ', length: '2:21', pedal: true, data: gymnopedie },
  { id: 'arabesque', title: 'アラベスク 第1番', composer: 'ドビュッシー', length: '2:56', pedal: true, data: arabesque },
  { id: 'entertainer', title: 'エンターテイナー', composer: 'ジョプリン', length: '4:13', pedal: false, data: entertainer },
];

export function loadSample(s: Sample): Song {
  const bin = atob(s.data.slice(s.data.indexOf(',') + 1));
  const song = parseMidi(Uint8Array.from(bin, (c) => c.charCodeAt(0)), s.title);
  song.composer = s.composer;
  if (song.parts.length === 2) { song.parts[0].name = '右手'; song.parts[1].name = '左手'; }
  return song;
}

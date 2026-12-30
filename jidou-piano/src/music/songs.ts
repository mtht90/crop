// 実演: MAESTRO v3 に記録された、国際ピアノコンクールでのピアニストの演奏(CC BY-NC-SA 4.0)
import ballade from '../songs/ballade.mid?inline';
import campanella from '../songs/campanella.mid?inline';
import clairdelune from '../songs/clairdelune.mid?inline';
import heroique from '../songs/heroique.mid?inline';
import nocturne from '../songs/nocturne.mid?inline';
import revolution from '../songs/revolution.mid?inline';
// 楽譜: Mutopia Project のパブリックドメイン版
import arabesque from '../songs/arabesque.mid?inline';
import elise from '../songs/elise.mid?inline';
import entertainer from '../songs/entertainer.mid?inline';
import fantaisie from '../songs/fantaisie.mid?inline';
import gymnopedie from '../songs/gymnopedie.mid?inline';
import koinu from '../songs/koinu.mid?inline';
import turca from '../songs/turca.mid?inline';
import { parseMidi } from './midi.ts';
import type { Song } from './types.ts';

export interface Sample { id: string; title: string; composer: string; length: string; live: boolean; data: string }

export const SAMPLES: Sample[] = [
  { id: 'clairdelune', title: '月の光', composer: 'ドビュッシー', length: '4:13', live: true, data: clairdelune },
  { id: 'nocturne', title: 'ノクターン 第2番', composer: 'ショパン', length: '3:40', live: true, data: nocturne },
  { id: 'campanella', title: 'ラ・カンパネラ', composer: 'リスト', length: '4:25', live: true, data: campanella },
  { id: 'heroique', title: '英雄ポロネーズ', composer: 'ショパン', length: '6:19', live: true, data: heroique },
  { id: 'revolution', title: '革命のエチュード', composer: 'ショパン', length: '2:17', live: true, data: revolution },
  { id: 'ballade', title: 'バラード 第1番', composer: 'ショパン', length: '9:04', live: true, data: ballade },
  { id: 'elise', title: 'エリーゼのために', composer: 'ベートーヴェン', length: '2:10', live: false, data: elise },
  { id: 'turca', title: 'トルコ行進曲', composer: 'モーツァルト', length: '4:15', live: false, data: turca },
  { id: 'koinu', title: '子犬のワルツ', composer: 'ショパン', length: '1:30', live: false, data: koinu },
  { id: 'fantaisie', title: '幻想即興曲', composer: 'ショパン', length: '4:14', live: false, data: fantaisie },
  { id: 'gymnopedie', title: 'ジムノペディ 第1番', composer: 'サティ', length: '2:21', live: false, data: gymnopedie },
  { id: 'arabesque', title: 'アラベスク 第1番', composer: 'ドビュッシー', length: '2:56', live: false, data: arabesque },
  { id: 'entertainer', title: 'エンターテイナー', composer: 'ジョプリン', length: '4:13', live: false, data: entertainer },
];

export function loadSample(s: Sample): Song {
  const bin = atob(s.data.slice(s.data.indexOf(',') + 1));
  const song = parseMidi(Uint8Array.from(bin, (c) => c.charCodeAt(0)), s.title);
  song.composer = s.composer;
  if (song.parts.length === 2 && !s.live) { song.parts[0].name = '右手'; song.parts[1].name = '左手'; }
  return song;
}

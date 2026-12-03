import { PROLOGUE, S1 } from './s1';
import { S2 } from './s2';
import { S3 } from './s3';
import type { Chapter } from './types';

export { CAST, castFor, HERO_LOOKS, DEFAULT_HERO } from './cast';
export { PROLOGUE };
export type { Beat, Chapter, Cast } from './types';

/** the chapters (章) of the story; each is twelve episodes (話) */
export const PARTS: { no: number; name: string; title: string }[] = [
  { no: 1, name: '第一章', title: '光らないカード' },
  { no: 2, name: '第二章', title: '禁じられた名' },
  { no: 3, name: '第三章', title: '門の向こう' },
];
/** every episode, in order */
export const CHAPTERS: Chapter[] = [...S1, ...S2, ...S3];

export const chapterById = (id: string) => CHAPTERS.find((c) => c.id === id);
export const chapterOfRival = (rivalId: string) => CHAPTERS.find((c) => c.rival === rivalId);
/** episode number within its chapter (1–12) */
export const episodeNo = (c: Chapter) => CHAPTERS.filter((x) => x.part === c.part).indexOf(c) + 1;
/** "第一章 第3話" */
export const episodeLabel = (c: Chapter) => `${PARTS[c.part - 1].name} 第${episodeNo(c)}話`;

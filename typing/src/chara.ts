// キャラの一覧(収録・オンライン・自分の VRM)と、読み込み・キャッシュ
import galleryData from './gallery.json';
import { cacheGet, cachePut } from './store';

export type BundledChara = {
  file: string;
  thumb: string;
  name: string;
  source: string;
  url: string;
  license: string;
  author: string;
  copyright: string;
  credit: boolean;
  /** VRM の置き場所(なければ ./vrm/<file>) */
  src?: string;
};
export type GalleryCollection = { name: string; orig: string; license: string; items: [string, string, string][] };

export const gallery = galleryData as GalleryCollection[];

/** いま選んでいるキャラ */
export type CharaRef =
  | { kind: 'bundled'; file: string }
  | { kind: 'online'; url: string; name: string }
  | { kind: 'custom' }
  | { kind: 'default' };

const KEY = 'uchikomi.chara';
export function savedChara(): CharaRef | null {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? 'null');
  } catch {
    return null;
  }
}
export function saveChara(c: CharaRef) {
  localStorage.setItem(KEY, JSON.stringify(c));
}

let bundledCache: BundledChara[] | null = null;
export async function bundled(): Promise<BundledChara[]> {
  if (bundledCache) return bundledCache;
  try {
    const r = await fetch('./vrm/index.json');
    bundledCache = r.ok ? await r.json() : [];
  } catch {
    bundledCache = [];
  }
  return bundledCache!;
}

export async function loadBundled(file: string): Promise<ArrayBuffer> {
  // アーティファクト版は VRM を別の置き場(asset)に置いていて、その場所が src に入っている
  const src = (await bundled()).find((m) => m.file === file)?.src;
  const r = await fetch(src ?? `./vrm/${file}`);
  if (!r.ok) throw new Error(`${file} が見つかりません`);
  return r.arrayBuffer();
}

declare global {
  interface Window {
    native?: {
      download(url: string): Promise<Uint8Array>;
      version?(): Promise<string>;
      restartToUpdate?(): Promise<void>;
      onUpdate?(fn: (m: { state: 'downloading' | 'ready'; version: string }) => void): void;
    };
  }
}

const IPFS = ['https://dweb.link/ipfs/', 'https://ipfs.io/ipfs/', 'https://gateway.pinata.cloud/ipfs/', 'https://w3s.link/ipfs/'];
export function urlCandidates(url: string): string[] {
  const m = url.match(/\/ipfs\/(.+)$/);
  if (!m) return [url];
  return [url, ...IPFS.map((g) => g + m[1]).filter((u) => u !== url)];
}

/** オンラインのキャラを取る(一度取ったら IndexedDB にしまっておく) */
export async function loadOnline(url: string): Promise<ArrayBuffer> {
  const cached = await cacheGet(url).catch(() => undefined);
  if (cached) return cached;
  let buf: ArrayBuffer | null = null;
  if (window.native) {
    const u8 = await window.native.download(url);
    buf = u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength) as ArrayBuffer;
  } else {
    let last: unknown;
    for (const u of urlCandidates(url)) {
      try {
        const r = await fetch(u);
        if (!r.ok) throw new Error(String(r.status));
        buf = await r.arrayBuffer();
        break;
      } catch (e) {
        last = e;
      }
    }
    if (!buf) throw last instanceof Error ? last : new Error('ダウンロードできませんでした');
  }
  await cachePut(url, buf).catch(() => {});
  return buf;
}

export async function isCached(url: string) {
  return !!(await cacheGet(url).catch(() => undefined));
}

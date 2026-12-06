// 素材の場所。本番ビルドでは assets の下のフォルダごとに束ねたファイル(scripts/pack_assets.py)から取り出す。
const PACKS = ["units", "portraits", "sfx", "ext", "world"] as const;
const urls = new Map<string, string>();
const TYPES: Record<string, string> = { png: "image/png", webp: "image/webp", jpg: "image/jpeg", mp3: "audio/mpeg", glb: "model/gltf-binary", hdr: "application/octet-stream" };
let packed = false;

/** 束ねたファイルがあれば読み込む。開発サーバーでは何もしない。 */
export async function loadPacks(onProgress?: (k: number) => void) {
  if (!import.meta.env.PROD) return;
  let done = 0;
  await Promise.all(
    PACKS.map(async (p) => {
      const res = await fetch(`assets/${p}.json`);
      if (!res.ok) throw new Error(`素材が読めない: ${p}`);
      const index = (await res.json()) as Record<string, string>;
      for (const [name, b64] of Object.entries(index)) {
        const ext = name.slice(name.lastIndexOf(".") + 1);
        const bin = atob(b64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        urls.set(`assets/${p}/${name}`, URL.createObjectURL(new Blob([bytes], { type: TYPES[ext] })));
      }
      onProgress?.(++done / PACKS.length);
    }),
  );
  packed = true;
}

export const asset = (path: string) => (packed ? (urls.get(path) ?? path) : path);

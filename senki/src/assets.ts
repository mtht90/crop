// 素材の場所。本番ビルドでは assets の下のフォルダごとに束ねたファイル(scripts/pack_assets.py)から取り出す。
const urls = new Map<string, string>();
const TYPES: Record<string, string> = { png: "image/png", webp: "image/webp", jpg: "image/jpeg", mp3: "audio/mpeg", glb: "model/gltf-binary", hdr: "application/octet-stream" };
let packed = false;

/** 束ねたファイルがあれば読み込む(一覧 packs.json の順に、4 つずつ並べて)。開発サーバーでは何もしない。 */
export async function loadPacks(onProgress?: (k: number) => void) {
  if (!import.meta.env.PROD) return;
  const list = await getJson<string[]>("assets/packs.json");
  let done = 0;
  const queue = [...list];
  const worker = async () => {
    for (let fn = queue.shift(); fn; fn = queue.shift()) {
      const index = await getJson<Record<string, string>>(`assets/${fn}`);
      for (const [name, b64] of Object.entries(index)) {
        const ext = name.slice(name.lastIndexOf(".") + 1);
        const bin = atob(b64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        urls.set(`assets/${name}`, URL.createObjectURL(new Blob([bytes], { type: TYPES[ext] })));
      }
      onProgress?.(++done / list.length);
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  packed = true;
}

/** 読めなければ 2 回まで取り直す。 */
async function getJson<T>(url: string): Promise<T> {
  let err: unknown;
  for (let i = 0; i < 3; i++) {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`${res.status} ${url}`);
      return (await res.json()) as T;
    } catch (e) {
      err = e;
      await new Promise((r) => setTimeout(r, 600 * (i + 1)));
    }
  }
  throw new Error(`素材が読めない: ${url} (${String(err)})`);
}

export const asset = (path: string) => (packed ? (urls.get(path) ?? path) : path);

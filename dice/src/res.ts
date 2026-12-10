// ファイルの置き場所。アーティファクト版では 3D モデル(.glb/.vrm)だけ別の場所(アセット)に置くので、
// asset-map.json(パス → URL の対応表)を見て読み替える
const BASE = import.meta.env.BASE_URL;
let map: Record<string, string> = {};
export async function initRes() {
  if (import.meta.env.MODE !== 'artifact') return;
  try { map = await (await fetch(`${BASE}asset-map.json`)).json(); } catch (e) { console.warn('asset-map', e); }
}
export const res = (path: string) => map[path] ?? `${BASE}${path}`;

// Resolves a library path (local/...) to a URL.
// Normal mode: the file itself. Artifact mode (window.ASSET_BUNDLES set): files are packed into
// bundles/*.bin (see tools/build_artifact.py); a slice of the bundle becomes a blob: URL.
export const ART = !!window.ASSET_BUNDLES;
const enc = (p) => p.split('/').map(encodeURIComponent).join('/');
let index = null;
// base64 text -> ArrayBuffer (artifact hosting serves only text/image/media types)
function unb64(t) {
  t = t.trim();
  if (Uint8Array.fromBase64) return Uint8Array.fromBase64(t).buffer;
  const s = atob(t), a = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i);
  return a.buffer;
}
const bufs = {}, urls = {};
const getIndex = () => (index ??= fetch('bundles/index.json').then((r) => r.json()));

export async function url(path) {
  if (!path || /^(https?:|blob:|data:)/.test(path)) return path;
  if (!ART) return enc(path);
  if (urls[path]) return urls[path];
  const ix = await getIndex();
  const e = ix.files[path];
  if (!e) throw new Error('not bundled: ' + path);
  const [b, off, len, type] = e;
  bufs[b] ??= fetch('bundles/' + b).then((r) => { if (!r.ok) throw new Error(b + ' ' + r.status); return b.endsWith('.b64.txt') ? r.text().then(unb64) : r.arrayBuffer(); });
  const buf = await bufs[b];
  return (urls[path] = URL.createObjectURL(new Blob([new Uint8Array(buf, off, len)], { type })));
}

// keep the file extension visible to loaders that sniff it
export async function urlWithExt(path) {
  const u = await url(path);
  return u.startsWith('blob:') ? u + '#.' + path.split('.').pop().toLowerCase() : u;
}

export async function json(path) {
  if (!ART) return (await fetch(path)).json();
  const ix = await getIndex();
  if (ix.gz?.[path]) {
    const r = await fetch(ix.gz[path]);
    const bytes = ix.gz[path].endsWith('.b64.txt') ? unb64(await r.text()) : await r.arrayBuffer();
    const ds = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    return JSON.parse(await new Response(ds).text());
  }
  return (await fetch(await url(path))).json();
}

// <img> whose src is resolved later
export function img(path, attrs = {}) {
  const el = document.createElement('img');
  for (const [k, v] of Object.entries(attrs)) if (v != null) el.setAttribute(k, v);
  if (/^(https?:|blob:|data:)/.test(path) || !ART) el.src = /^(https?:|blob:|data:)/.test(path) ? path : enc(path);
  else url(path).then((u) => (el.src = u)).catch(() => (el.style.visibility = 'hidden'));
  return el;
}

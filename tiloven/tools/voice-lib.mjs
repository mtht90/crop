// 声の検証用: スペクトルと PNG
import { deflateSync } from 'node:zlib';
export function fft(re, im) { const n = re.length; for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  for (let len = 2; len <= n; len <<= 1) { const a = -2 * Math.PI / len; for (let i = 0; i < n; i += len) for (let k = 0; k < len / 2; k++) { const c = Math.cos(a * k), s = Math.sin(a * k), p = i + k, q = p + len / 2, x = re[q] * c - im[q] * s, y = re[q] * s + im[q] * c; re[q] = re[p] - x; im[q] = im[p] - y; re[p] += x; im[p] += y; } } }
export function power(sig, size) { const re = new Float64Array(size), im = new Float64Array(size), n = Math.min(size, sig.length); for (let i = 0; i < n; i++) re[i] = sig[i] * (.5 - .5 * Math.cos(2 * Math.PI * i / n)); fft(re, im); return Float64Array.from({ length: size / 2 }, (_, i) => re[i] ** 2 + im[i] ** 2); }
export function centroid(sig, sr) { const p = power(sig, 4096); let a = 0, b = 0; p.forEach((v, i) => { a += v * i * sr / 4096; b += v; }); return a / b; }
/** 線形予測でフォルマント(山)を測る */
export function formants(sig, sr, order = Math.round(sr / 1000) + 2) {
  const n = sig.length, x = new Float64Array(n); for (let i = 0; i < n; i++) x[i] = (sig[i] - (i ? .94 * sig[i - 1] : 0)) * (.54 - .46 * Math.cos(2 * Math.PI * i / (n - 1)));
  const r = []; for (let k = 0; k <= order; k++) { let s = 0; for (let i = k; i < n; i++) s += x[i] * x[i - k]; r.push(s); }
  let a = [1], e = r[0]; for (let i = 1; i <= order; i++) { let k = 0; for (let j = 0; j < i; j++) k -= a[j] * r[i - j]; k /= e; const b = [...a, 0]; for (let j = 1; j <= i; j++) b[j] += k * (a[i - j] ?? 0); a = b; e *= 1 - k * k; }
  const g = f => { let re = 0, im = 0; a.forEach((c, k) => { re += c * Math.cos(2 * Math.PI * f / sr * k); im -= c * Math.sin(2 * Math.PI * f / sr * k); }); return -Math.log(re * re + im * im); };
  const out = []; for (let f = 150; f < sr / 2 - 100; f += 5) if (g(f) > g(f - 5) && g(f) >= g(f + 5)) out.push(f); return out;
}
export function png(w, h, rgb) { const crcT = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; }), crc = b => { let c = ~0; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0; };
  const chunk = (t, d) => { const b = Buffer.concat([Buffer.from(t), d]), o = Buffer.alloc(8 + b.length); o.writeUInt32BE(d.length); b.copy(o, 4); o.writeUInt32BE(crc(b), 4 + b.length); return o; };
  const raw = Buffer.alloc(h * (w * 3 + 1)); for (let y = 0; y < h; y++) Buffer.from(rgb.buffer, y * w * 3, w * 3).copy(raw, y * (w * 3 + 1) + 1);
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 2; return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]); }
/** 上=波形、下=スペクトログラム(0〜maxHz)。赤線=音の境目、青線=1kHz ごと */
export function spectrogram(sig, sr, { width = 1400, height = 420, maxHz = 9000, marks = [] } = {}) {
  const wave = 90, H = wave + height, rgb = new Uint8Array(width * H * 3).fill(255), set = (x, y, c) => { if (x >= 0 && x < width && y >= 0 && y < H) rgb.set(c, (y * width + x) * 3); };
  const win = Math.round(sr * .006), size = 512;
  for (let x = 0; x < width; x++) { const c = Math.floor(x / width * sig.length), s = sig.subarray(Math.max(0, c - win / 2), c + win / 2), p = power(s, size); let lo = 0, hi = 0; for (const v of sig.subarray(c, c + sig.length / width)) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
    for (let y = Math.round(45 - hi * 44); y <= 45 - lo * 44; y++) set(x, y, [40, 60, 90]);
    for (let y = 0; y < height; y++) { const f = (1 - y / height) * maxHz, i = f / sr * size, k = Math.floor(i), v = p[k] + ((p[k + 1] ?? 0) - p[k]) * (i - k), db = 10 * Math.log10(v * (1 + (f / 1500) ** 2) + 1e-9), g = Math.max(0, Math.min(255, 255 - (db + 28) * 5)); set(x, wave + y, [g, g, g]); } }
  for (let f = 1000; f < maxHz; f += 1000) for (let x = 0; x < width; x += 6) set(x, wave + Math.round((1 - f / maxHz) * height), [60, 120, 255]);
  for (const t of marks) for (let y = 0; y < H; y += 2) set(Math.round(t * sr / sig.length * width), y, [230, 60, 60]);
  return png(width, H, rgb); }

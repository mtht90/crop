// 盤。同じ色を 8 方向につなぐ。玉の見た目は skin() で差し替える
const W = 6, H = 5, N = W * H;
const COL = ['#e23a22', '#2387d8', '#f2a90c', '#3f9e48']; // 線と火花の色
export const GEMS = { glass: 'ガラス玉', stone: '光る石', gem: '宝石', crystal: '結晶', pottery: '金継ぎ', core: '機械の核', light: 'ともしび', coin: '錆びたメダル' }; // gems/<名前>.webp に 4 色が横並び
const near = (a, b) => a !== b && Math.abs(a % W - b % W) < 2 && Math.abs((a / W | 0) - (b / W | 0)) < 2;
export class Board {
  constructor(cv, done) {
    this.cv = cv; this.x = cv.getContext('2d'); this.done = done; this.chain = []; this.g = Array(N).fill(null); this.fly = []; this.lock = false; this.style = 'glass'; this.img = {}; this.fill();
    let hold = null; const at = (e, first) => { const r = cv.getBoundingClientRect(), px = (e.x - r.left - this.pad) / this.c, py = (e.y - r.top - this.pad) / this.c, a = Math.floor(px), b = Math.floor(py); return a < 0 || b < 0 || a >= W || b >= H || (!first && Math.hypot(px - a - .5, py - b - .5) > .42) ? -1 : b * W + a; };
    cv.addEventListener('pointerdown', e => { if (hold || this.lock) return; const i = at(e, true); if (i < 0) return; hold = { id: e.pointerId, x: e.clientX, y: e.clientY }; try { cv.setPointerCapture(e.pointerId); } catch {} this.chain = [i]; });
    cv.addEventListener('pointermove', e => {
      if (hold?.id !== e.pointerId) return; const dx = e.clientX - hold.x, dy = e.clientY - hold.y, n = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 6));
      for (let k = 1; k <= n; k++) { const i = at({ x: hold.x + dx * k / n, y: hold.y + dy * k / n }), c = this.chain; if (i < 0 || !c.length) continue; if (i === c.at(-2)) c.pop(); else if (!c.includes(i) && near(i, c.at(-1)) && this.g[i].k === this.g[c[0]].k) c.push(i); }
      hold.x = e.clientX; hold.y = e.clientY; const r = cv.getBoundingClientRect(); this.tip = [e.clientX - r.left, e.clientY - r.top];
    });
    const end = ok => e => { if (hold?.id !== e.pointerId) return; hold = null; this.tip = null; const c = this.chain; this.chain = []; if (!ok || c.length < 3) return; const k = this.g[c[0]].k; for (const i of c) { this.fly.push({ i, k, a: 0 }); this.g[i] = null; } this.fill(); this.done(c.length, k); };
    cv.addEventListener('pointerup', end(true)); cv.addEventListener('pointercancel', end(false)); cv.addEventListener('contextmenu', e => e.preventDefault());
  }
  size(w, h) {
    this.c = Math.floor(Math.min((w - 16) / W, (h - 16) / H, 76)); this.pad = 8; const d = Math.min(devicePixelRatio || 1, 3), a = this.c * W + 16, b = this.c * H + 16;
    this.cv.width = a * d; this.cv.height = b * d; this.cv.style.width = a + 'px'; this.cv.style.height = b + 'px'; this.d = d; this.skin();
  }
  // 玉の絵を今の大きさに縮めておく。読み込むまでは色の丸で遊べる
  skin(s = this.style) {
    this.style = s; const im = this.img[s] ||= Object.assign(new Image(), { src: `gems/${s}.webp`, onload: () => this.style === s && this.skin() }), c = this.c, d = this.d; if (!c) return;
    this.spr = COL.map((col, k) => { const o = document.createElement('canvas'), n = o.width = o.height = Math.round(c * d), x = o.getContext('2d'); x.imageSmoothingQuality = 'high';
      if (im.complete && im.naturalWidth) { if (s !== 'light') { x.shadowColor = '#0006'; x.shadowBlur = n * .06; x.shadowOffsetY = n * .035; } x.drawImage(im, k * 320, 0, 320, 320, n * .04, n * .03, n * .92, n * .92); }
      else { x.fillStyle = col; x.arc(n / 2, n / 2, n * .4, 0, 7); x.fill(); } return o; });
  }
  fill() {
    const g = this.g; for (let a = 0; a < W; a++) { let to = H - 1; for (let b = H - 1; b >= 0; b--) { const p = g[b * W + a]; if (p) { g[b * W + a] = null; g[to-- * W + a] = p; } } }
    const f = g.map((p, i) => p ? -1 : i).filter(i => i >= 0), gap = {}; for (const i of f) gap[i % W] = (gap[i % W] || 0) + 1;
    for (const i of f) g[i] = { k: 0, y: (i / W | 0) - gap[i % W], v: 0 }; for (let t = 0; t < 60; t++) { for (const i of f) g[i].k = Math.random() * 4 | 0; if (this.big() >= 5) break; }
  }
  big() { const s = new Set(); let m = 0; for (let i = 0; i < N; i++) { if (s.has(i)) continue; const q = [i]; s.add(i); let n = 0; while (q.length) { const a = q.pop(); n++; for (let b = 0; b < N; b++) if (!s.has(b) && near(a, b) && this.g[a].k === this.g[b].k) { s.add(b); q.push(b); } } m = Math.max(m, n); } return m; }
  at(i) { return [this.pad + (i % W + .5) * this.c, this.pad + ((i / W | 0) + .5) * this.c]; }
  draw(dt) {
    const { x, c, d, chain } = this; if (!c) return; x.setTransform(d, 0, 0, d, 0, 0); x.clearRect(0, 0, 999, 999); const k0 = chain.length ? this.g[chain[0]].k : -1;
    this.g.forEach((p, i) => { const r = i / W | 0; p.v = p.y < r ? p.v + dt * 80 : 0; p.y = Math.min(r, p.y + p.v * dt); const a = this.pad + i % W * c, b = this.pad + p.y * c, on = chain.includes(i), z = on ? 1.14 : 1; x.globalAlpha = k0 < 0 || p.k === k0 ? 1 : .34; x.drawImage(this.spr[p.k], a - (z - 1) * c / 2, b - (z - 1) * c / 2, c * z, c * z); }); x.globalAlpha = 1;
    this.fly = this.fly.filter(f => { f.a += dt * 4.5; if (f.a > 1) return false; const [a, b] = this.at(f.i), z = c * (1 + f.a * .5); x.globalAlpha = 1 - f.a; x.drawImage(this.spr[f.k], a - z / 2, b - z / 2 - f.a * 26, z, z); x.globalAlpha = 1; return true; });
    if (chain.length) {
      x.lineCap = x.lineJoin = 'round'; x.beginPath(); chain.forEach((i, n) => { const p = this.at(i); n ? x.lineTo(...p) : x.moveTo(...p); }); if (this.tip) x.lineTo(...this.tip); x.strokeStyle = COL[k0]; x.lineWidth = 15; x.globalAlpha = .45; x.stroke(); x.globalAlpha = 1; x.strokeStyle = '#fff'; x.lineWidth = 6; x.stroke();
      if (chain.length > 2) { const [a, b] = this.at(chain.at(-1)); x.font = `700 ${Math.min(56, 28 + chain.length * 2.4)}px ${getComputedStyle(document.body).fontFamily}`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineWidth = 8; x.strokeStyle = '#20242e'; const u = Math.min(this.c * W - 14, Math.max(30, a)), v = Math.max(28, b - c * 1.05); x.strokeText(chain.length, u, v); x.fillStyle = '#fff'; x.fillText(chain.length, u, v); }
    }
  }
}
export const COLORS = COL;

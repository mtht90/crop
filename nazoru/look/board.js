// 盤。同じ色を 8 方向につなぐ。世界ごとに玉の見た目だけ変わる
const W = 6, H = 5, N = W * H;
const COL = { glass: ['#f0553f', '#2f9df0', '#ffc02e', '#46b65a'], flat: ['#b8493a', '#3f6f8c', '#d3a23a', '#6f8a55'], lantern: ['#ff5c3d', '#4aa8ff', '#ffc93d', '#4fd394'] };
const near = (a, b) => a !== b && Math.abs(a % W - b % W) < 2 && Math.abs((a / W | 0) - (b / W | 0)) < 2;
// 炎・水・雷・葉
function glyph(x, k, r) {
  x.beginPath();
  if (k === 0) { x.moveTo(0, -r); x.bezierCurveTo(r * .2, -r * .35, r * .85, -r * .1, r * .62, r * .5); x.bezierCurveTo(r * .4, r * 1.05, -r * .5, r * 1.05, -r * .64, r * .4); x.bezierCurveTo(-r * .7, 0, -r * .4, -r * .1, -r * .32, -r * .42); x.bezierCurveTo(-r * .1, -r * .25, -r * .05, -r * .5, 0, -r); }
  if (k === 1) { x.moveTo(0, -r); x.bezierCurveTo(r * .35, -r * .35, r * .72, 0, r * .68, r * .35); x.arc(0, r * .3, r * .68, 0, Math.PI); x.bezierCurveTo(-r * .72, 0, -r * .35, -r * .35, 0, -r); }
  if (k === 2) { x.moveTo(r * .2, -r); x.lineTo(-r * .6, r * .15); x.lineTo(-r * .05, r * .15); x.lineTo(-r * .25, r); x.lineTo(r * .6, -r * .22); x.lineTo(r * .05, -r * .22); x.closePath(); }
  if (k === 3) { x.moveTo(-r * .75, r * .75); x.bezierCurveTo(-r * 1.1, -r * .5, 0, -r * .9, r * .85, -r * .85); x.bezierCurveTo(r * .9, r * .1, r * .35, r * 1, -r * .75, r * .75); }
  x.fill();
}
export class Board {
  constructor(cv, done) {
    this.cv = cv; this.x = cv.getContext('2d'); this.done = done; this.chain = []; this.g = Array(N).fill(null); this.fly = []; this.lock = false; this.style = 'glass'; this.fill();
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
  skin(s = this.style) {
    this.style = s; const c = this.c, d = this.d; if (!c) return;
    this.spr = COL[s].map((col, k) => { const o = document.createElement('canvas'); o.width = o.height = c * d; const x = o.getContext('2d'), r = c * .41; x.scale(d, d); x.translate(c / 2, c / 2);
      if (s === 'flat') { x.fillStyle = '#8f866f'; x.beginPath(); x.roundRect(-r, -r + 2, r * 2, r * 2, r * .3); x.fill(); x.fillStyle = '#e9e2d0'; x.beginPath(); x.roundRect(-r, -r, r * 2, r * 2 - 2, r * .3); x.fill(); x.strokeStyle = col; x.lineWidth = 2.5; x.strokeRect(-r * .74, -r * .74, r * 1.48, r * 1.48 - 2); x.fillStyle = col; glyph(x, k, r * .52); return o; }
      const g = x.createRadialGradient(-r * .3, -r * .4, r * .1, 0, 0, r); g.addColorStop(0, `color-mix(in srgb,${col} 45%,#fff)`); g.addColorStop(.55, col); g.addColorStop(1, `color-mix(in srgb,${col} 72%,#2a1240)`);
      if (s === 'lantern') { x.fillStyle = '#1c1430'; for (const y of [-r, r - r * .16]) { x.beginPath(); x.roundRect(-r * .45, y, r * .9, r * .17, 2); x.fill(); } x.fillStyle = g; x.beginPath(); x.ellipse(0, 0, r, r * .86, 0, 0, 7); x.fill(); x.strokeStyle = '#1c143038'; x.lineWidth = 1.4; for (const y of [-.5, -.18, .18, .5]) { const w = Math.sqrt(1 - (y / .86) ** 2) * r; x.beginPath(); x.ellipse(0, y * r, w, r * .06, 0, 0, Math.PI); x.stroke(); } x.fillStyle = '#fff6e0'; glyph(x, k, r * .5); return o; }
      x.fillStyle = '#5a4a3030'; x.beginPath(); x.arc(0, 2.5, r, 0, 7); x.fill(); x.fillStyle = g; x.beginPath(); x.arc(0, 0, r, 0, 7); x.fill(); x.fillStyle = '#fffffff0'; glyph(x, k, r * .54); x.fillStyle = '#ffffff70'; x.beginPath(); x.ellipse(-r * .3, -r * .62, r * .34, r * .16, -.5, 0, 7); x.fill(); return o; });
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
      x.lineCap = x.lineJoin = 'round'; x.beginPath(); chain.forEach((i, n) => { const p = this.at(i); n ? x.lineTo(...p) : x.moveTo(...p); }); if (this.tip) x.lineTo(...this.tip); x.strokeStyle = COL[this.style][k0]; x.lineWidth = 15; x.globalAlpha = .45; x.stroke(); x.globalAlpha = 1; x.strokeStyle = '#fff'; x.lineWidth = 6; x.stroke();
      if (chain.length > 2) { const [a, b] = this.at(chain.at(-1)); x.font = `700 ${Math.min(56, 28 + chain.length * 2.4)}px ${getComputedStyle(document.body).fontFamily}`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineWidth = 8; x.strokeStyle = '#20242e'; const u = Math.min(this.c * W - 14, Math.max(30, a)), v = Math.max(28, b - c * 1.05); x.strokeText(chain.length, u, v); x.fillStyle = '#fff'; x.fillText(chain.length, u, v); }
    }
  }
}
export const COLORS = COL;

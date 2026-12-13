// 声道の図: のど(左)から唇(右)までの断面積を、太さの変わる管として描く。
// 下に、その形で決まる共鳴(フォルマント)の高さと、いま鳴っている音のスペクトルを重ねる。

import { DX, formantsOf } from './tract';

export interface TubeState {
  A: ArrayLike<number>;
  velum: number;
  velumAt: number;
  /** 声門のすき間 cm^2 */
  ag: number;
  noiseAt?: number;
}

export class TubeView {
  private ctx: CanvasRenderingContext2D;
  private w = 0;
  private h = 0;
  private fCache: { key: string; f: number[] } = { key: '', f: [] };
  private spec: Uint8Array<ArrayBuffer> | null = null;

  constructor(private canvas: HTMLCanvasElement, private readout: HTMLElement) {
    this.ctx = canvas.getContext('2d')!;
  }

  private fit() {
    const r = this.canvas.getBoundingClientRect();
    const dpr = Math.min(devicePixelRatio, 2);
    const w = Math.round(r.width * dpr), h = Math.round(r.height * dpr);
    if (w !== this.canvas.width || h !== this.canvas.height) { this.canvas.width = w; this.canvas.height = h; }
    this.w = w; this.h = h;
    return dpr;
  }

  draw(s: TubeState, analyser: AnalyserNode | null, sampleRate: number) {
    const dpr = this.fit();
    const { ctx, w, h } = this;
    if (!w || !h) return;
    ctx.clearRect(0, 0, w, h);
    const n = s.A.length;
    const L = n * DX;
    const pad = 8 * dpr;
    const tubeH = h * 0.58;
    const mid = pad + tubeH / 2;
    const x0 = pad + 14 * dpr, x1 = w - pad - 6 * dpr;
    const xs = (i: number) => x0 + ((x1 - x0) * i) / n;
    // 太さ: 半径に比例(断面積 8 cm^2 で管の高さいっぱい)
    const rad = (a: number) => Math.sqrt(Math.max(a, 0) / 8) * (tubeH / 2 - 2 * dpr);

    // 目盛り(1 cm ごと、唇から数える)
    ctx.strokeStyle = 'rgba(139,148,158,0.18)';
    ctx.lineWidth = dpr;
    for (let cm = 0; cm <= L; cm += 1) {
      const x = x1 - ((x1 - x0) * cm) / L;
      ctx.beginPath(); ctx.moveTo(x, mid - tubeH / 2); ctx.lineTo(x, mid + tubeH / 2); ctx.stroke();
    }

    // 鼻への分かれ道(軟口蓋)
    if (s.velum > 0.01) {
      const xv = xs(s.velumAt);
      const wv = Math.max(1.5 * dpr, rad(s.velum) * 1.2);
      ctx.fillStyle = 'rgba(255,170,90,0.55)';
      ctx.fillRect(xv - wv / 2, mid - tubeH / 2 - 2 * dpr, wv, tubeH / 2 - rad(s.A[s.velumAt]) + 2 * dpr);
    }

    // 管
    ctx.beginPath();
    for (let i = 0; i < n; i++) { const r = rad(s.A[i]); i ? ctx.lineTo(xs(i), mid - r) : ctx.moveTo(xs(i), mid - r); ctx.lineTo(xs(i + 1), mid - r); }
    for (let i = n - 1; i >= 0; i--) { const r = rad(s.A[i]); ctx.lineTo(xs(i + 1), mid + r); ctx.lineTo(xs(i), mid + r); }
    ctx.closePath();
    const grd = ctx.createLinearGradient(x0, 0, x1, 0);
    grd.addColorStop(0, '#d4566b'); grd.addColorStop(1, '#f08a7a');
    ctx.fillStyle = grd;
    ctx.fill();

    // 声門(左端): すき間の大きさ
    const gr = Math.min(tubeH / 2, rad(s.ag) * 1.6);
    ctx.fillStyle = '#e6edf3';
    ctx.fillRect(x0 - 8 * dpr, mid - tubeH / 2, 4 * dpr, tubeH / 2 - gr);
    ctx.fillRect(x0 - 8 * dpr, mid + gr, 4 * dpr, tubeH / 2 - gr);

    // 乱流の出ているところ
    if (s.noiseAt !== undefined && s.noiseAt >= 0) {
      ctx.fillStyle = 'rgba(121,192,255,0.9)';
      ctx.beginPath(); ctx.arc(xs(s.noiseAt + 0.5), mid, 3 * dpr, 0, Math.PI * 2); ctx.fill();
    }

    ctx.fillStyle = '#8b949e';
    ctx.font = `${10 * dpr}px system-ui, sans-serif`;
    ctx.textBaseline = 'top';
    ctx.fillText('のど', pad, mid + tubeH / 2 + 2 * dpr);
    const lip = '唇';
    ctx.fillText(lip, w - pad - ctx.measureText(lip).width, mid + tubeH / 2 + 2 * dpr);
    const nose = '鼻へ';
    if (s.velum > 0.01) ctx.fillText(nose, xs(s.velumAt) - ctx.measureText(nose).width / 2, pad - 6 * dpr);

    // ---- スペクトルと共鳴 ----
    const sy0 = mid + tubeH / 2 + 14 * dpr, sy1 = h - 2 * dpr;
    const FMAX = 5000;
    const fx = (f: number) => x0 + ((x1 - x0) * f) / FMAX;
    if (analyser) {
      if (!this.spec || this.spec.length !== analyser.frequencyBinCount) this.spec = new Uint8Array(analyser.frequencyBinCount);
      analyser.getByteFrequencyData(this.spec);
      const binHz = sampleRate / analyser.fftSize;
      ctx.beginPath();
      let started = false;
      for (let b = 1; b * binHz <= FMAX; b++) {
        const y = sy1 - ((sy1 - sy0) * this.spec[b]) / 255;
        const x = fx(b * binHz);
        if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = 'rgba(121,192,255,0.85)';
      ctx.lineWidth = 1.2 * dpr;
      ctx.stroke();
    }
    // 形から計算した共鳴(閉じていないとき)
    let minA = Infinity;
    for (let i = 2; i < n; i++) minA = Math.min(minA, s.A[i]);
    const key = Array.prototype.map.call(s.A, (a: number) => a.toFixed(2)).join(',');
    if (key !== this.fCache.key) this.fCache = { key, f: minA > 0.02 ? formantsOf(s.A, 4, FMAX) : [] };
    const fs = this.fCache.f;
    ctx.strokeStyle = 'rgba(255,214,102,0.7)';
    ctx.lineWidth = dpr;
    ctx.setLineDash([3 * dpr, 3 * dpr]);
    for (const f of fs) { ctx.beginPath(); ctx.moveTo(fx(f), sy0); ctx.lineTo(fx(f), sy1); ctx.stroke(); }
    ctx.setLineDash([]);
    ctx.fillStyle = '#6e7681';
    for (const k of [1000, 2000, 3000, 4000]) ctx.fillText(`${k / 1000}k`, fx(k) + 2 * dpr, sy1 - 11 * dpr);

    this.readout.textContent = fs.length
      ? fs.slice(0, 3).map((f, i) => `F${i + 1} ${Math.round(f)}`).join('  ') + ' Hz'
      : '口が閉じています';
  }
}

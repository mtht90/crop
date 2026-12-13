// その場で鳴らす声(あいうえおボタン・スライダー)。声道の物理計算をそのまま音の処理の中で回す。

import { Tract, FS } from './tract';
import { NEUTRAL, vowelArea, type VowelP } from './artic';
import { VOICE_KINDS, type VoiceKind } from './articulate';

export const SAMPLE_RATE = FS / 2; // 44100 Hz

export interface LiveTarget {
  p: VowelP;
  velum: number;
  abduct: number;
  f0: number;
  /** 声を出しているか(肺から息を送り、声帯を震わせる) */
  on: boolean;
}

export class LiveVoice {
  tract: Tract;
  kind: VoiceKind = 'male';
  readonly target: LiveTarget = { p: { ...NEUTRAL }, velum: 0, abduct: 0.012, f0: 130, on: false };
  /** 実際に使っている値(目標へなめらかに近づける) */
  readonly cur: { p: VowelP; velum: number; abduct: number; f0: number; vib: number; ps: number };
  private node: ScriptProcessorNode | null = null;
  private idle = 0;
  private buf = new Float32Array(32);
  private bufPos = 32;
  /** 声門の開き(表示用、最近の最小と最大) */
  agMin = 0;
  agMax = 0;
  private agLo = 1;
  private agHi = 0;
  private agCount = 0;

  constructor() {
    this.tract = new Tract(VOICE_KINDS.male.length);
    this.cur = { p: { ...NEUTRAL }, velum: 0, abduct: 0.2, f0: 130, vib: 0, ps: 0 };
    vowelArea(NEUTRAL, this.tract.n, this.tract.target);
    this.tract.A.set(this.tract.target);
  }

  setKind(kind: VoiceKind) {
    if (kind === this.kind) return;
    this.kind = kind;
    const t = new Tract(VOICE_KINDS[kind].length);
    t.vibArea = VOICE_KINDS[kind].vibArea;
    vowelArea(this.cur.p, t.n, t.target);
    t.A.set(t.target);
    this.tract = t;
  }

  get sounding() { return this.target.on || this.cur.ps > 300; }

  /** 音の出口につなぐ(最初の一回だけ) */
  connect(ctx: AudioContext, dest: AudioNode) {
    if (this.node) return;
    // ScriptProcessor は古い仕組みだが、別ファイルを読みこめない置き場所でも動く
    const node = ctx.createScriptProcessor(1024, 0, 1);
    node.onaudioprocess = (e) => this.fill(e.outputBuffer.getChannelData(0));
    node.connect(dest);
    this.node = node;
  }

  private control() {
    const c = this.cur, t = this.target;
    const k = 0.02; // 32 サンプルごとに 2% ずつ(約 35 ms でなじむ)
    for (const key of Object.keys(c.p) as (keyof VowelP)[]) c.p[key] += (t.p[key] - c.p[key]) * k * 1.6;
    c.velum += (t.velum - c.velum) * k * 2;
    const wantAb = t.on ? t.abduct : 0.25;
    c.abduct += (wantAb - c.abduct) * k * 2;
    c.vib += ((t.on && t.abduct < 0.15 ? 1 : 0) - c.vib) * k * 2;
    c.ps += ((t.on ? 8000 : 0) - c.ps) * k * 1.5;
    c.f0 += (t.f0 - c.f0) * k * 3;
    const tr = this.tract;
    vowelArea(c.p, tr.n, tr.target);
    tr.velum = c.velum;
    tr.vibArea = VOICE_KINDS[this.kind].vibArea;
    tr.glottis = { f0: c.f0, abduct: c.abduct, vib: c.vib, ps: c.ps, oq: VOICE_KINDS[this.kind].oq };
  }

  private fill(out: Float32Array) {
    // 声を出していないあいだは計算を止める(息の音も消えたら)
    if (!this.target.on && this.cur.ps < 5) {
      this.idle++;
      if (this.idle > 4) {
        out.fill(0);
        // 構えだけは追いかける(3D と声道の図のため)
        for (let i = 0; i < out.length; i += 32) this.control();
        this.tract.A.set(this.tract.target);
        this.agMin = this.agMax = this.cur.abduct;
        return;
      }
    } else this.idle = 0;
    for (let i = 0; i < out.length; i++) {
      if (this.bufPos >= 32) {
        this.control();
        this.tract.render(this.buf, 0, 32);
        this.bufPos = 0;
        const ag = this.tract.out.ag;
        this.agLo = Math.min(this.agLo, ag);
        this.agHi = Math.max(this.agHi, ag);
        if (++this.agCount >= 48) {
          this.agMin = this.agLo; this.agMax = this.agHi;
          this.agLo = 1; this.agHi = 0; this.agCount = 0;
        }
      }
      // 物理計算の音は大きさが決まっていないので、ほどよい大きさに
      out[i] = Math.tanh(this.buf[this.bufPos++] * 0.03);
    }
  }
}

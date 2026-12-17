// やさしいベルの音(WebAudio で作るので音声ファイルはいらない)
let ctx = null;

function bell(at, freq, gain, len = 1.6) {
  const out = ctx.createGain();
  out.gain.setValueAtTime(0, at);
  out.gain.linearRampToValueAtTime(gain, at + 0.008);
  out.gain.exponentialRampToValueAtTime(0.0001, at + len);
  out.connect(ctx.destination);
  // 基音 + 少し鳴る倍音(マリンバ / グロッケンっぽく)
  for (const [mul, g, type] of [[1, 1, 'sine'], [2, 0.18, 'sine'], [3.01, 0.08, 'triangle'], [4.2, 0.03, 'sine']]) {
    const o = ctx.createOscillator();
    const og = ctx.createGain();
    o.type = type;
    o.frequency.value = freq * mul;
    og.gain.value = g;
    o.connect(og).connect(out);
    o.start(at);
    o.stop(at + len + 0.05);
  }
}

const NOTE = (n) => 440 * 2 ** ((n - 69) / 12);
const SONGS = {
  done: [[0, 84], [0.13, 88], [0.26, 91], [0.42, 96]], // ド ミ ソ ド
  rest: [[0, 91], [0.18, 84]], // ソ ド(やさしく)
  start: [[0, 88], [0.1, 91]],
};

export function chime(kind = 'done', volume = 0.22) {
  try {
    ctx ||= new AudioContext();
    if (ctx.state === 'suspended') ctx.resume();
    const t = ctx.currentTime + 0.03;
    const song = SONGS[kind] || SONGS.done;
    // 2 回くり返す(1 回目だけだと気づかないことがある)
    const reps = kind === 'done' ? 2 : 1;
    for (let r = 0; r < reps; r++) for (const [dt, n] of song) bell(t + r * 0.9 + dt, NOTE(n), volume * (kind === 'start' ? 0.5 : 1));
  } catch {
    // 音が出せない環境では何もしない
  }
}

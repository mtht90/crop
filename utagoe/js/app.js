import { Audio } from './audio.js';
import { buildPhraseList, composeMelody, STYLES, BANDS, noteName, noteNameJp, midiToHz, hzToMidi } from './corpus.js';
import { levelStats, rmsFrames, to16k, yin, comparePitch, estimateReverb, toneLevel, rangeFromF0, db } from './analysis.js';
import { floatToInt16, int16ToFloat, wavBytes } from './wav.js';
import { ZipWriter } from './zip.js';
import { store } from './store.js';
import { ALL_PHONEMES } from './kana.js';

const VERSION = 1;
const SESSION_SIZE = 30; // 1回のセッションで録るフレーズ数
const GOAL_MIN = 60; // 目標(分)
const PRE = 0.5; // 録音開始からカウントまでの無音(雑音の測定に使う)

const audio = new Audio();
const phrases = buildPhraseList();
const phraseById = new Map(phrases.map((p) => [p.id, p]));
const $ = (s, el = document) => el.querySelector(s);
const main = $('#main');
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let settings = {
  deviceId: '', range: null, env: null,
  guideVol: 0.5, guideDuring: true, metro: true, autoNext: false,
};
let takes = new Map(); // id → 記録(音声なし)
let frees = [];
let cleanups = [];
const onLeave = (fn) => cleanups.push(fn);

function toast(msg, ms = 2600) {
  const t = $('#toast');
  t.textContent = msg; t.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { t.hidden = true; }, ms);
}

async function saveSettings() { await store.setKV('settings', settings); }

// ---------- 全体の進み具合 ----------
function sungSeconds() {
  let s = 0;
  for (const t of takes.values()) s += t.sungSec || 0;
  for (const f of frees) s += f.duration || 0;
  return s;
}
function updateTotal() {
  const min = sungSeconds() / 60;
  $('#totalText').textContent = `${min.toFixed(1)}分 / 目標${GOAL_MIN}分`;
  $('#totalBar').style.width = `${Math.min(100, (min / GOAL_MIN) * 100)}%`;
}

// ---------- マイク ----------
async function ensureMic() {
  if (audio.ready) return true;
  try {
    await audio.open(settings.deviceId);
    audio.guideGain = settings.guideVol;
    return true;
  } catch (e) {
    console.error(e);
    toast(e.name === 'NotAllowedError' ? 'マイクの使用が許可されていません。アドレスバーの🔒から許可してください。' : `マイクを開けませんでした: ${e.message}`, 6000);
    return false;
  }
}

/** マイクの強さメーター */
function attachMeter(el) {
  let hold = 0, holdAt = 0;
  const bar = el.querySelector('i'), pk = el.querySelector('.peak');
  const toPct = (d) => Math.max(0, Math.min(100, ((d + 60) / 60) * 100));
  const off = audio.onInput((data) => {
    let p = 0;
    for (let i = 0; i < data.length; i++) { const v = Math.abs(data[i]); if (v > p) p = v; }
    const d = db(p);
    bar.style.width = `${toPct(d)}%`;
    const now = performance.now();
    if (d > hold || now - holdAt > 1500) { hold = d; holdAt = now; }
    pk.style.left = `${toPct(hold)}%`;
    bar.style.background = d > -1 ? 'var(--bad)' : d > -6 ? 'var(--warn)' : 'var(--ok)';
  });
  onLeave(off);
}
const meterHtml = '<div class="meter"><i></i><div class="peak"></div></div>';

/** n 秒録る。tick(残り秒) を呼ぶ */
async function recordFor(sec, tick) {
  const t0 = audio.startRec(audio.now + 0.05);
  const end = t0 + sec;
  while (audio.now < end) {
    tick && tick(Math.ceil(end - audio.now));
    await sleep(100);
  }
  return audio.stopRec(end);
}

// ---------- 画面の切りかえ ----------
const routes = {
  '': renderHome, check: renderCheck, range: renderRange, rec: renderRec, free: renderFree, export: renderExport,
};

function route() {
  cleanups.forEach((f) => { try { f(); } catch (e) { console.error(e); } });
  cleanups = [];
  if (audio.ctx) { audio.cancelRec(); audio.hush(); }
  const [path, q] = location.hash.replace(/^#\/?/, '').split('?');
  const params = new URLSearchParams(q || '');
  document.querySelectorAll('#nav a').forEach((a) => a.classList.toggle('on', a.getAttribute('href') === `#/${path}`));
  (routes[path] || renderHome)(params);
  window.scrollTo(0, 0);
}

// ---------- ホーム ----------
function nextPhrase(skip = new Set()) {
  return phrases.find((p) => !takes.has(p.id) && !skip.has(p.id));
}

function renderHome() {
  const min = sungSeconds() / 60;
  const done = takes.size;
  const steps = [
    { title: 'マニュアルを読む(5分)', body: '用意するもの・部屋の整え方・歌い方のコツ。最初に一度だけ。', href: 'manual.html', ext: true, ok: !!localStorage.getItem('utagoe.readManual') },
    { title: '環境チェック(3分)', body: 'マイク・静けさ・声の大きさ・ヘッドホンの音もれ・部屋の響きを測ります。', href: '#/check', ok: !!settings.env },
    { title: '音域チェック(1分)', body: '楽に出せる低い音〜高い音を測って、課題のメロディをあなたに合わせます。', href: '#/range', ok: !!settings.range },
    { title: `収録(${done} / ${phrases.length} フレーズ)`, body: `1回30フレーズ・約15分。1日2〜3回まで。全部で約${Math.round(phrases.length / SESSION_SIZE)}回。`, href: '#/rec', ok: done >= phrases.length },
    { title: 'じゆう録音(おまけ)', body: '好きな歌をアカペラで。あなたらしい歌い回しが一番出るデータになります。', href: '#/free', ok: frees.length > 0, optional: true },
    { title: '書き出し', body: '録った声をZIPにまとめてダウンロード。こまめに書き出すと安心です。', href: '#/export', ok: false },
  ];
  const nowIdx = steps.findIndex((s) => !s.ok && !s.optional);
  const ms = [
    [10, '声色の変換(RVC)が学習できる量'],
    [30, '歌声合成(DiffSinger)の最低ライン'],
    [60, 'おすすめの量。癖まで学習しやすい'],
    [Math.round(estimateAllMinutes()), 'キットの課題をすべて録った量'],
  ];
  main.innerHTML = `
    <h1>うたごえ録音キット</h1>
    <p class="lead">あなたの声で歌うAIを作るための、学習用の歌声を録るキットです。画面の指示どおりに進めれば、そのまま学習に使えるデータがそろいます。録音はこのパソコンの中にだけ保存され、どこにも送られません。</p>
    <div class="card">
      <ul class="steps">
        ${steps.map((s, i) => `
          <li>
            <div class="mark ${s.ok ? 'done' : i === nowIdx ? 'now' : ''}">${s.ok ? '✓' : i + 1}</div>
            <div class="grow">
              <b>${s.title}</b> ${s.optional ? '<span class="pill">任意</span>' : ''}<br>
              <span class="muted">${s.body}</span>
            </div>
            <a class="btn ${i === nowIdx ? 'primary' : ''}" href="${s.href}" ${s.ext ? 'target="_blank" data-manual' : ''}>${s.ok ? 'もう一度' : 'ひらく'}</a>
          </li>`).join('')}
      </ul>
    </div>
    <h2>どこまで録れたか(いま ${min.toFixed(1)} 分)</h2>
    <div class="milestones">
      ${ms.map(([m, t]) => `<div class="ms ${min >= m ? 'done' : ''}"><b>${min >= m ? '✓ ' : ''}${m}分</b>${t}</div>`).join('')}
    </div>
    <p class="muted small" style="margin-top:14px">分数は「歌っている部分」の長さです。録音ファイルの合計はこれより少し長くなります。</p>
  `;
  main.querySelectorAll('[data-manual]').forEach((a) => a.addEventListener('click', () => { localStorage.setItem('utagoe.readManual', '1'); setTimeout(renderHome, 500); }));
}

function estimateAllMinutes() {
  const range = settings.range || { lo: 48, hi: 67 };
  let s = 0;
  for (const p of phrases) { const m = composeMelody(p, range); s += (m.totalBeats * 60) / m.bpm; }
  return s / 60;
}

// ---------- 環境チェック ----------
function grade(level, text) { return { level, text }; }
function resHtml(r) {
  const icon = { ok: '✓', warn: '△', bad: '✕' }[r.level];
  return `<div class="res ${r.level}"><b>${icon}</b><span>${r.text}</span></div>`;
}

async function renderCheck() {
  const env = settings.env || {};
  main.innerHTML = `
    <h1>環境チェック</h1>
    <p class="lead">録音する場所で、ふだん録るときと同じ状態(マイクの位置・ヘッドホン・部屋)にしてから始めてください。上から順に進めます。</p>
    <div class="card" id="c-mic">
      <h3>1. マイクを選ぶ</h3>
      <p class="muted">USBマイクやオーディオインターフェースがあれば、それを選びます。パソコン内蔵のマイクは雑音と響きが入りやすいので、できれば避けます。</p>
      <div class="row"><select id="dev"><option value="">(既定のマイク)</option></select><button id="connect" class="primary">マイクをつなぐ</button></div>
      <div style="margin-top:12px">${meterHtml}</div>
      <p class="muted small" id="devInfo"></p>
    </div>
    <div class="card" id="c-quiet">
      <h3>2. 静けさ(3秒)</h3>
      <p class="muted">ボタンを押したら3秒間、音を立てずにじっとしていてください。エアコン・換気扇・パソコンのファンの音も測ります。</p>
      <div class="row"><button data-step="quiet">はかる</button><span class="count" id="cq"></span></div><div id="rq">${env.quiet ? env.quiet.map(resHtml).join('') : ''}</div>
    </div>
    <div class="card" id="c-voice">
      <h3>3. 声の大きさ(4秒)</h3>
      <p class="muted">マイクから<b>こぶし1〜2個ぶん(10〜20cm)</b>はなれて、歌の中で<b>いちばん大きく歌うくらいの声</b>で「あー」と出し続けてください。音が割れないかを確かめます。</p>
      <div class="row"><button data-step="voice">はかる</button><span class="count" id="cv"></span></div><div id="rv">${env.voice ? env.voice.map(resHtml).join('') : ''}</div>
    </div>
    <div class="card" id="c-leak">
      <h3>4. ヘッドホンの音もれ(3秒)</h3>
      <p class="muted">ヘッドホン(イヤホン)をつけて、ふだん歌うときの位置にいてください。ガイド音を鳴らして、それがマイクに入っていないかを調べます。声は出さないでください。</p>
      <div class="row"><button data-step="leak">はかる</button><label class="muted small">ガイドの音量 <input type="range" id="gv" min="0.05" max="1" step="0.05" value="${settings.guideVol}"></label></div><div id="rl">${env.leak ? env.leak.map(resHtml).join('') : ''}</div>
    </div>
    <div class="card" id="c-room">
      <h3>5. 部屋の響き</h3>
      <p class="muted">「パン!」の合図で、マイクから1mくらいの所で<b>手を1回だけ強くたたいて</b>ください。音が消えるまでの長さで、部屋の響きを測ります(目安です)。</p>
      <div class="row"><button data-step="room">はかる</button><span class="count" id="cr"></span></div><div id="rr">${env.room ? env.room.map(resHtml).join('') : ''}</div>
    </div>
    <div class="card hl" id="c-sum" ${settings.env && settings.env.at ? '' : 'hidden'}>
      <h3>結果</h3>
      <div id="sum"></div>
      <div class="row" style="margin-top:10px"><a class="btn primary" href="#/range">次へ: 音域チェック</a></div>
    </div>
  `;
  const dev = $('#dev');
  const fillDevices = async () => {
    const list = await Audio.devices();
    dev.innerHTML = '<option value="">(既定のマイク)</option>' + list.map((d) => `<option value="${esc(d.deviceId)}" ${d.deviceId === settings.deviceId ? 'selected' : ''}>${esc(d.label || 'マイク')}</option>`).join('');
  };
  fillDevices();
  const showDev = () => {
    if (!audio.ready) return;
    const s = audio.trackSettings || {};
    $('#devInfo').textContent = `使用中: ${audio.deviceLabel || '(名前なし)'} / ${audio.sampleRate} Hz` +
      (s.echoCancellation || s.noiseSuppression || s.autoGainControl ? ' ⚠ ブラウザの音声加工が切れていません' : '');
  };
  const connect = async () => {
    settings.deviceId = dev.value;
    if (audio.ready) audio.close();
    if (await ensureMic()) { await fillDevices(); dev.value = settings.deviceId; attachMeter($('.meter', $('#c-mic'))); showDev(); saveSettings(); }
  };
  $('#connect').onclick = connect;
  dev.onchange = connect;
  if (audio.ready) { attachMeter($('.meter', $('#c-mic'))); showDev(); }
  $('#gv').oninput = (e) => { settings.guideVol = +e.target.value; audio.guideGain = settings.guideVol; saveSettings(); };

  const e = settings.env ? { ...settings.env } : {};
  const busy = (on) => main.querySelectorAll('[data-step],#connect').forEach((b) => { b.disabled = on; });

  main.querySelectorAll('[data-step]').forEach((btn) => btn.addEventListener('click', async () => {
    if (!(await ensureMic())) return;
    attachMeter($('.meter', $('#c-mic'))); showDev();
    busy(true);
    try {
      const step = btn.dataset.step;
      if (step === 'quiet') {
        const x = await recordFor(3, (s) => { $('#cq').textContent = s; });
        $('#cq').textContent = '';
        const st = levelStats(x, Math.floor(x.length * 0.1));
        e.noiseDb = st.rmsDb;
        e.noiseTone = toneLevel(x.subarray(Math.floor(x.length * 0.2)), audio.sampleRate, 440);
        e.quiet = [st.rmsDb < -60 ? grade('ok', `とても静かです(${st.rmsDb.toFixed(0)} dB)`)
          : st.rmsDb < -50 ? grade('warn', `少し雑音があります(${st.rmsDb.toFixed(0)} dB)。エアコン・換気扇を止める、パソコンからマイクを離すと良くなります。`)
            : grade('bad', `雑音が大きいです(${st.rmsDb.toFixed(0)} dB)。音の出る機械を止めるか、静かな部屋・時間帯に変えてください。`)];
        $('#rq').innerHTML = e.quiet.map(resHtml).join('');
      } else if (step === 'voice') {
        const x = await recordFor(4, (s) => { $('#cv').textContent = s; });
        $('#cv').textContent = '';
        const st = levelStats(x);
        const fr = Array.from(rmsFrames(x, audio.sampleRate)).sort((a, b) => b - a);
        const loud = fr[Math.floor(fr.length * 0.3)] ?? -90;
        e.voicePeakDb = st.peakDb; e.voiceDb = loud;
        const out = [];
        if (st.clip > 3) out.push(grade('bad', '音が割れています。マイクから少し離れるか、マイク(インターフェース)の入力つまみを下げて、もう一度。'));
        else if (st.peakDb > -3) out.push(grade('warn', `ぎりぎりです(最大 ${st.peakDb.toFixed(1)} dB)。もう少し入力を下げると安心です。`));
        else if (st.peakDb < -24) out.push(grade('bad', `声が小さすぎます(最大 ${st.peakDb.toFixed(0)} dB)。マイクに近づくか、入力つまみを上げて、もう一度。`));
        else if (st.peakDb < -15) out.push(grade('warn', `少し小さめです(最大 ${st.peakDb.toFixed(0)} dB)。最大が -12〜-6 dB くらいになると理想です。`));
        else out.push(grade('ok', `ちょうど良い大きさです(最大 ${st.peakDb.toFixed(1)} dB)。この距離・入力つまみの位置を覚えておいてください(写真をとっておくと確実)。`));
        if (e.noiseDb != null) {
          const snr = loud - e.noiseDb;
          e.snr = snr;
          out.push(snr >= 40 ? grade('ok', `声と雑音の差: ${snr.toFixed(0)} dB(十分)`)
            : snr >= 30 ? grade('warn', `声と雑音の差: ${snr.toFixed(0)} dB(もう少し欲しい。目安は40 dB以上)`)
              : grade('bad', `声と雑音の差: ${snr.toFixed(0)} dB(雑音が目立ちます)`));
        }
        e.voice = out;
        $('#rv').innerHTML = out.map(resHtml).join('');
      } else if (step === 'leak') {
        const t0 = audio.startRec(audio.now + 0.05);
        audio.tone(t0 + 0.3, 2.4, 440);
        const x = await (async () => { while (audio.now < t0 + 3) await sleep(50); return audio.stopRec(t0 + 3); })();
        const seg = x.subarray(Math.floor(audio.sampleRate * 0.6), Math.floor(audio.sampleRate * 2.6));
        const lv = toneLevel(seg, audio.sampleRate, 440);
        const base = e.noiseTone ?? -100;
        const diff = lv - base;
        e.leakDb = diff;
        e.leak = [diff < 10 ? grade('ok', 'ガイド音はマイクに入っていません。')
          : diff < 25 ? grade('warn', 'ガイド音が少しマイクに入っています。ヘッドホンの音量を下げるか、密閉型のヘッドホンを使ってください。')
            : grade('bad', 'ガイド音がはっきりマイクに入っています。スピーカーから鳴っていませんか? ヘッドホンをつけてください。')];
        $('#rl').innerHTML = e.leak.map(resHtml).join('');
      } else if (step === 'room') {
        const cr = $('#cr');
        const x = await recordFor(4, (s) => { cr.textContent = s > 1 ? s - 1 : 'パン!'; });
        cr.textContent = '';
        const r = estimateReverb(x, audio.sampleRate);
        if (!r.ok) e.room = [grade('warn', 'うまく測れませんでした。「パン!」が出たら、もっと強く1回だけたたいてください。')];
        else {
          e.rt60 = r.rt60;
          e.room = [r.rt60 < 0.35 ? grade('ok', `響きは少なめです(約${r.rt60.toFixed(2)}秒)。`)
            : r.rt60 < 0.6 ? grade('warn', `少し響きます(約${r.rt60.toFixed(2)}秒)。カーテンを閉める、後ろに布団や毛布をかける、部屋の角を避けると良くなります。`)
              : grade('bad', `よく響く部屋です(約${r.rt60.toFixed(2)}秒)。響きが入ると学習した声もお風呂っぽくなります。布団をかぶる、クローゼットの服の前で録るなど工夫してください。`)];
        }
        $('#rr').innerHTML = e.room.map(resHtml).join('');
      }
      e.at = Date.now(); e.deviceLabel = audio.deviceLabel; e.sampleRate = audio.sampleRate;
      settings.env = e;
      await saveSettings();
      showSummary();
    } finally { busy(false); }
  }));

  function showSummary() {
    const e2 = settings.env;
    if (!e2) return;
    const all = ['quiet', 'voice', 'leak', 'room'];
    const missing = all.filter((k) => !e2[k]);
    const bads = all.flatMap((k) => (e2[k] || []).filter((r) => r.level === 'bad'));
    $('#c-sum').hidden = false;
    $('#sum').innerHTML = missing.length
      ? `<p>まだ測っていない項目があります(${missing.length}つ)。</p>`
      : bads.length
        ? `<p><b style="color:var(--bad)">✕ が ${bads.length} つあります。</b>直してから測り直すのがおすすめです。どうしても直せない場合は、そのまま進んでも録音はできます(仕上がりの声に影響します)。</p>`
        : '<p><b style="color:var(--ok)">録音できる環境です。</b>この状態(マイクの位置・入力つまみ・部屋)を毎回そろえてください。</p>';
  }
  showSummary();
}

// ---------- 音域チェック ----------
function renderRange() {
  const r = settings.range || { lo: 48, hi: 67 };
  let cur = { ...r };
  main.innerHTML = `
    <h1>音域チェック</h1>
    <p class="lead">課題のメロディを、あなたが<b>楽に</b>出せる高さに合わせるためのチェックです。裏声で無理に出す音は入れません(地声と裏声の切りかわりは、あとで「高め」の課題で自然に録れます)。</p>
    <div class="card">
      <h3>1. はかる(12秒)</h3>
      <p class="muted">「あー」の声で、<b>いちばん低い楽な声 → いちばん高い楽な声 → また低い声</b>へと、サイレンのようにゆっくり上がって下がってください。</p>
      <div class="row"><button id="go" class="primary">はかる</button><span class="count" id="cnt"></span><span class="count" id="live" style="color:var(--blue)"></span></div>
      <div id="res"></div>
    </div>
    <div class="card">
      <h3>2. 確かめて決める</h3>
      <p class="muted">▶ で音を鳴らして、両はしの音が<b>のどに力を入れずに</b>出せるか確かめてください。きつければ内側へずらします。</p>
      <div class="row" style="margin:6px 0"><span style="width:6em">いちばん低い</span><button data-d="lo" data-v="-1">−</button><b id="lo" style="width:7em;text-align:center"></b><button data-d="lo" data-v="1">＋</button><button data-p="lo">▶</button></div>
      <div class="row" style="margin:6px 0"><span style="width:6em">いちばん高い</span><button data-d="hi" data-v="-1">−</button><b id="hi" style="width:7em;text-align:center"></b><button data-d="hi" data-v="1">＋</button><button data-p="hi">▶</button></div>
      <p class="muted small">はかれない時の目安: 低めの声の人 ド3〜ソ4 / 高めの声の人 ソ3〜レ5
        <button id="pm" class="small">低めの声にする</button> <button id="pf" class="small">高めの声にする</button></p>
      <p id="warnRange" class="muted small"></p>
      <div class="row" style="margin-top:10px"><button id="save" class="primary">この音域で決定</button></div>
    </div>
  `;
  const show = () => {
    $('#lo').textContent = `${noteNameJp(cur.lo)} (${noteName(cur.lo)})`;
    $('#hi').textContent = `${noteNameJp(cur.hi)} (${noteName(cur.hi)})`;
    const span = cur.hi - cur.lo;
    $('#warnRange').textContent = span < 10 ? '⚠ 音域がせまいです(10半音以上あると、いろいろな高さの声が録れます)' : `${span} 半音の音域です。`;
  };
  show();
  main.querySelectorAll('[data-d]').forEach((b) => b.addEventListener('click', () => {
    cur[b.dataset.d] += +b.dataset.v;
    if (cur.hi - cur.lo < 5) cur[b.dataset.d] -= +b.dataset.v;
    show();
  }));
  main.querySelectorAll('[data-p]').forEach((b) => b.addEventListener('click', async () => {
    if (!(await ensureMic())) return;
    audio.tone(audio.now + 0.05, 1.2, midiToHz(cur[b.dataset.p]));
  }));
  $('#pm').onclick = () => { cur = { lo: 48, hi: 67 }; show(); };
  $('#pf').onclick = () => { cur = { lo: 55, hi: 74 }; show(); };
  $('#save').onclick = async () => {
    settings.range = { ...cur };
    await saveSettings();
    toast(takes.size ? '保存しました。すでに録ったフレーズはそのまま、これから録る分に使います。' : '保存しました');
    location.hash = '#/rec';
  };
  $('#go').onclick = async () => {
    if (!(await ensureMic())) return;
    $('#go').disabled = true;
    const ring = new Float32Array(2048);
    const off = audio.onInput((data) => {
      ring.copyWithin(0, data.length); ring.set(data, ring.length - data.length);
      const y = yin(to16k(ring, audio.sampleRate));
      const f = y.f0[y.f0.length - 1];
      $('#live').textContent = f > 0 ? noteNameJp(Math.round(hzToMidi(f))) : '';
    });
    onLeave(off);
    const x = await recordFor(12, (s) => { $('#cnt').textContent = s; });
    off();
    $('#cnt').textContent = ''; $('#live').textContent = '';
    $('#go').disabled = false;
    const res = rangeFromF0(yin(to16k(x, audio.sampleRate)).f0);
    if (!res) { $('#res').innerHTML = resHtml(grade('warn', '声がうまく拾えませんでした。もう少し大きな声で、もう一度。')); return; }
    const lo = Math.round(res.lo), hi = Math.round(res.hi);
    // 両はしは少し内側を「楽な音域」にする
    cur = { lo: lo + 2, hi: hi - 2 };
    if (cur.hi - cur.lo < 8) { const c = Math.round((lo + hi) / 2); cur = { lo: c - 4, hi: c + 4 }; }
    $('#res').innerHTML = resHtml(grade('ok', `出ていた音: ${noteNameJp(lo)} 〜 ${noteNameJp(hi)}。少し内側を「楽な音域」にしました。下で確かめてください。`));
    show();
  };
}

// ---------- 収録 ----------
function session() {
  const s = JSON.parse(sessionStorage.getItem('utagoe.session') || 'null');
  return s;
}
function setSession(s) { sessionStorage.setItem('utagoe.session', JSON.stringify(s)); }

function renderRec(params) {
  if (!settings.range) {
    main.innerHTML = `<h1>収録</h1><div class="card"><p>先に<b>音域チェック</b>をしてください。メロディをあなたの声の高さに合わせます。</p><a class="btn primary" href="#/range">音域チェックへ</a></div>`;
    return;
  }
  const s = session();
  const pid = params.get('id');
  if (!pid && (!s || s.count >= SESSION_SIZE)) return renderPreSession(s);
  const p = pid ? phraseById.get(pid) : nextPhrase(new Set(s ? s.skipped : []));
  if (!p) {
    main.innerHTML = `<h1>収録</h1><div class="card hl"><h3>🎉 課題フレーズをすべて録り終えました!</h3><p>おつかれさまでした。書き出しをして、次のステップ(学習)へ進みましょう。<b>じゆう録音</b>を足すと、さらにあなたらしさが出ます。</p><div class="row"><a class="btn primary" href="#/export">書き出しへ</a><a class="btn" href="#/free">じゆう録音</a></div></div>`;
    return;
  }
  renderPhrase(p, !!pid);
}

function renderPreSession(prev) {
  const doneBefore = prev && prev.count >= SESSION_SIZE;
  const env = settings.env;
  main.innerHTML = `
    <h1>収録をはじめる前に</h1>
    ${doneBefore ? `<div class="card hl"><h3>☕ 1セッション(${SESSION_SIZE}フレーズ)おつかれさまでした</h3><p>のどを休めましょう。<b>15分以上</b>あけて、水を飲んでから次へ。1日に録るのは<b>2〜3セッションまで</b>がおすすめです(声が疲れると、いつもと違う声になり学習が乱れます)。</p></div>` : ''}
    <div class="card">
      <h3>毎回のチェック(全部にチェックを入れてください)</h3>
      <div class="checks">
        <label><input type="checkbox"><span>前回と<b>同じマイク・同じ位置・同じ入力つまみ</b>になっている</span></label>
        <label><input type="checkbox"><span><b>ヘッドホン</b>をつけた(ガイド音がマイクに入らないように)</span></label>
        <label><input type="checkbox"><span>エアコン・換気扇・音の出る機械を止めた / スマホを機内モードにした</span></label>
        <label><input type="checkbox"><span>水を飲んだ・<b>軽くウォームアップ</b>した(ハミングや「リップロール」を2〜3分)</span></label>
        <label><input type="checkbox"><span>のどの調子はふつう(かぜ・声がれ・寝起きの声のときは録らない)</span></label>
      </div>
    </div>
    <div class="card">
      <h3>声の大きさの確認(4秒)</h3>
      <p class="muted">いつもの距離で、大きめの声で「あー」。${env && env.voicePeakDb != null ? `環境チェックのときの最大は <b>${env.voicePeakDb.toFixed(1)} dB</b> でした。近ければOKです。` : ''}</p>
      <div class="row"><button id="lv">はかる</button><span class="count" id="lvc"></span></div>
      <div style="margin-top:8px">${meterHtml}</div>
      <div id="lvr"></div>
    </div>
    <div class="card">
      <h3>ガイドの設定</h3>
      <div class="checks">
        <label><input type="checkbox" id="gd" ${settings.guideDuring ? 'checked' : ''}><span>録音中もお手本のメロディを鳴らす(ヘッドホンから)</span></label>
        <label><input type="checkbox" id="mt" ${settings.metro ? 'checked' : ''}><span>録音中も拍のクリックを鳴らす</span></label>
        <label><input type="checkbox" id="an" ${settings.autoNext ? 'checked' : ''}><span>問題がなければ自動で次のフレーズへ進む</span></label>
      </div>
      <label class="muted small">ガイドの音量 <input type="range" id="gv" min="0.05" max="1" step="0.05" value="${settings.guideVol}"></label>
    </div>
    <div class="row"><button id="start" class="primary big" disabled>収録スタート(${SESSION_SIZE}フレーズ)</button><span class="muted small">残り ${phrases.length - takes.size} フレーズ</span></div>
  `;
  const boxes = [...main.querySelectorAll('.checks input[type=checkbox]:not(#gd):not(#mt):not(#an)')];
  const upd = () => { $('#start').disabled = !boxes.every((b) => b.checked); };
  boxes.forEach((b) => b.addEventListener('change', upd));
  $('#gd').onchange = (e) => { settings.guideDuring = e.target.checked; saveSettings(); };
  $('#mt').onchange = (e) => { settings.metro = e.target.checked; saveSettings(); };
  $('#an').onchange = (e) => { settings.autoNext = e.target.checked; saveSettings(); };
  $('#gv').oninput = (e) => { settings.guideVol = +e.target.value; audio.guideGain = settings.guideVol; saveSettings(); };
  $('#lv').onclick = async () => {
    if (!(await ensureMic())) return;
    attachMeter($('.meter', main));
    $('#lv').disabled = true;
    const x = await recordFor(4, (n) => { $('#lvc').textContent = n; });
    $('#lvc').textContent = ''; $('#lv').disabled = false;
    const st = levelStats(x);
    const base = env && env.voicePeakDb;
    let r;
    if (st.clip > 3) r = grade('bad', '音が割れています。入力を下げるか、少し離れてください。');
    else if (base != null && Math.abs(st.peakDb - base) > 6) r = grade('warn', `前回(${base.toFixed(1)} dB)と ${Math.abs(st.peakDb - base).toFixed(0)} dB ちがいます(今回 ${st.peakDb.toFixed(1)} dB)。マイクの距離・入力つまみを前回に合わせてください。声の大きさの違いなら問題ありません。`);
    else r = grade('ok', `最大 ${st.peakDb.toFixed(1)} dB。いつもどおりです。`);
    $('#lvr').innerHTML = resHtml(r);
  };
  $('#start').onclick = async () => {
    if (!(await ensureMic())) return;
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
    setSession({ count: 0, startedAt: Date.now(), skipped: [] });
    location.hash = '#/rec';
    route();
  };
}

/** フレーズの時間割(録音の先頭からの秒) */
function timeline(mel) {
  const spb = 60 / mel.bpm;
  const first = PRE + 4 * spb;
  const notes = mel.notes.map((n) => ({ ...n, start: first + n.beat * spb, dur: n.beats * spb }));
  const end = first + mel.totalBeats * spb;
  return { spb, first, notes, end, total: end + 0.9 };
}

function renderPhrase(p, single) {
  const prevTake = takes.get(p.id);
  const mel = prevTake ? prevTake.melody : composeMelody(p, settings.range);
  const tl = timeline(mel);
  const s = session() || { count: 0, skipped: [] };
  const idx = phrases.indexOf(p);
  const st = STYLES[p.style];
  main.innerHTML = `
    <div class="phrase-head">
      <span class="pill accent">${single ? '録り直し' : `このセッション ${s.count + 1} / ${SESSION_SIZE}`}</span>
      <span class="pill">全体 ${idx + 1} / ${phrases.length}</span>
      <span class="pill">${st.name}</span><span class="pill">${BANDS[p.band]}</span>
      <span class="pill">テンポ ${mel.bpm}</span>
      <span class="muted small grow" style="text-align:right">${p.id}</span>
    </div>
    <div class="lyrics" id="ly">${lyricsHtml(mel.notes)}</div>
    <div class="meaning">${esc(p.text)} ― <b>${st.hint}</b></div>
    <canvas class="roll" id="roll"></canvas>
    <div class="status" id="status">${prevTake ? '前に録った声があります。録り直すと上書きされます。' : '<kbd>P</kbd> でお手本を聴いてから、<kbd>Space</kbd> で録音。'}</div>
    <div class="controls">
      <button id="listen">▶ お手本<kbd>P</kbd></button>
      <button id="rec" class="rec big">● 録音<kbd>Space</kbd></button>
      <span class="count" id="count"></span>
      <button id="mine" ${prevTake ? '' : 'disabled'}>▷ 自分の声<kbd>L</kbd></button>
      <span class="grow"></span>
      ${single ? '<a class="btn" href="#/export">一覧へもどる</a>' : '<button id="skip">とばす</button>'}
      <button id="next" class="ok" ${prevTake && !single ? '' : 'disabled'}>✓ 次へ<kbd>Enter</kbd></button>
    </div>
    <div id="checks">${prevTake ? prevTake.flags.map((f) => resHtml(f)).join('') : ''}</div>
    <p class="muted small" style="margin-top:16px">歌い方: お手本の音の高さとリズムに合わせつつ、<b>声の出し方・しゃくり・ビブラート・語尾は、あなたのふだんの歌い方で</b>。お手本の機械っぽい歌い方はまねしないでください。</p>
  `;
  const canvas = $('#roll');
  const ly = [...$('#ly').querySelectorAll('span[data-i]')];
  let state = 'idle';
  let live = []; // 録音中の音の高さ {t, m}
  let f0pts = null;
  let lastPcm = null, lastSr = 0, lastOffset = prevTake ? prevTake.offset : 0;
  let playhead = -1;
  let raf = 0;

  const draw = () => drawRoll(canvas, tl, { live, f0pts, playhead, offset: lastOffset });
  draw();
  const ro = new ResizeObserver(draw); ro.observe(canvas);
  onLeave(() => { ro.disconnect(); cancelAnimationFrame(raf); });

  // 前の録音の音の高さを表示
  if (prevTake) {
    store.get('audio', 't:' + p.id).then((a) => {
      if (!a) return;
      lastPcm = int16ToFloat(a.pcm); lastSr = a.sampleRate;
      // 保存した音声は先頭を切ってあるので、そのぶん戻す
      f0pts = f0Points(lastPcm, lastSr, prevTake.trimStart - prevTake.offset);
      draw();
    });
  }

  const highlight = (t) => {
    // t: 録音の先頭からの秒(予定の時刻)
    ly.forEach((el, i) => { const n = tl.notes[i]; el.classList.toggle('now', t >= n.start && t < n.start + n.dur); });
  };

  const setButtons = () => {
    $('#listen').disabled = state !== 'idle' && state !== 'review';
    $('#rec').disabled = state === 'count' || state === 'rec' || state === 'analyzing';
    $('#rec').innerHTML = state === 'review' || prevTake ? '↺ 録り直す<kbd>Space</kbd>' : '● 録音<kbd>Space</kbd>';
    $('#mine').disabled = !lastPcm || state === 'rec' || state === 'count';
  };
  setButtons();

  const listen = async () => {
    if (!(await ensureMic())) return;
    audio.hush();
    const t0 = audio.now + 0.1 - tl.first + 0.3; // カウントは鳴らさず、すぐメロディ
    for (const n of tl.notes) audio.tone(t0 + n.start, n.dur, midiToHz(n.midi));
    cancelAnimationFrame(raf);
    const loop = () => {
      const t = audio.now - t0;
      highlight(t); playhead = t; draw();
      if (t < tl.end + 0.2) raf = requestAnimationFrame(loop); else { playhead = -1; highlight(-1); draw(); }
    };
    loop();
  };

  const record = async () => {
    if (!(await ensureMic())) return;
    audio.hush();
    cancelAnimationFrame(raf);
    state = 'count'; setButtons();
    $('#checks').innerHTML = '';
    $('#next').disabled = true;
    live = []; f0pts = null;
    const sr = audio.sampleRate;
    const t0 = audio.startRec(audio.now + 0.15);
    for (let i = 0; i < 4; i++) audio.click(t0 + PRE + i * tl.spb, i === 0);
    if (settings.guideDuring) for (const n of tl.notes) audio.tone(t0 + n.start, n.dur, midiToHz(n.midi), 0.8);
    if (settings.metro) {
      for (let b = 0; b < Math.ceil((tl.end - tl.first) / tl.spb); b++) audio.click(t0 + tl.first + b * tl.spb, b % 4 === 0, 0.35);
    }
    // 録音中の音の高さ
    const ring = new Float32Array(2048);
    const off = audio.onInput((data, frame) => {
      ring.copyWithin(0, data.length); ring.set(data, ring.length - data.length);
      const t = (frame + data.length) / sr - t0;
      if (t < tl.first - tl.spb) return;
      const y = yin(to16k(ring, sr));
      const f = y.f0[y.f0.length - 1];
      if (f > 0) live.push({ t: t - 0.03, m: hzToMidi(f) });
    });
    onLeave(off);
    $('#status').textContent = 'カウントのあとに歌いはじめます…';
    const stopAt = t0 + tl.total;
    await new Promise((res) => {
      const loop = () => {
        if (state !== 'count' && state !== 'rec') return res();
        const t = audio.now - t0;
        if (t < tl.first) {
          const left = Math.ceil((tl.first - t) / tl.spb);
          $('#count').textContent = t >= PRE ? Math.min(4, left) : '';
        } else {
          if (state === 'count') { state = 'rec'; setButtons(); $('#status').textContent = '♪ 歌ってください'; }
          $('#count').textContent = '';
        }
        highlight(t); playhead = t; draw();
        if (audio.now >= stopAt) return res();
        raf = requestAnimationFrame(loop);
      };
      loop();
    });
    off();
    if (state !== 'rec' && state !== 'count') return;
    const x = await audio.stopRec(stopAt);
    playhead = -1; highlight(-1);
    state = 'analyzing'; setButtons();
    $('#status').textContent = 'チェック中…';
    await sleep(10);
    const result = analyzeTake(x, sr, tl);
    lastPcm = x; lastSr = sr; lastOffset = result.offset;
    f0pts = result.f0pts;
    draw();
    // 保存(前後を少し残して切る)
    const trimStart = Math.max(0, tl.first + result.offset - 0.6);
    const pcm = floatToInt16(x.subarray(Math.floor(trimStart * sr)));
    const meta = {
      id: p.id, round: p.round, src: p.src, text: p.text, kana: p.kana, style: p.style, band: p.band,
      melody: mel, bpm: mel.bpm, sampleRate: sr,
      offset: result.offset, trimStart,
      // 保存した音声の中での各音のおおよその位置(秒)
      notes: tl.notes.map((n) => ({ kana: n.kana, ph: n.ph, midi: n.midi, start: +(n.start + result.offset - trimStart).toFixed(3), dur: +n.dur.toFixed(3) })),
      duration: pcm.length / sr,
      sungSec: tl.end - tl.first,
      flags: result.flags, level: result.level,
      noiseDb: result.noiseDb, peakDb: result.peakDb, inTune: result.inTune,
      device: audio.deviceLabel, at: Date.now(), exported: false,
      tries: (takes.get(p.id)?.tries || 0) + 1,
    };
    try {
      await store.putWithAudio('takes', meta, { id: 't:' + p.id, pcm, sampleRate: sr });
    } catch (e) {
      toast(`保存できませんでした: ${e.message}`, 8000);
      state = 'review'; setButtons();
      return;
    }
    const isNew = !takes.has(p.id);
    takes.set(p.id, meta);
    updateTotal();
    if (isNew && !single) { const ss = session() || { count: 0, skipped: [] }; ss.count++; setSession(ss); }
    state = 'review'; setButtons();
    $('#checks').innerHTML = result.flags.map(resHtml).join('');
    $('#status').innerHTML = result.level === 'bad' ? '<span style="color:var(--bad)">録り直しをおすすめします</span>(<kbd>Space</kbd>)'
      : result.level === 'warn' ? '気になる点があります。このままでもOK、気になれば録り直し。' : '<span style="color:var(--ok)">OK! 保存しました。</span>';
    $('#next').disabled = single;
    if (single) $('#status').innerHTML += ' <a href="#/export">一覧へもどる</a>';
    if (settings.autoNext && result.level === 'ok' && !single) { await sleep(900); if (state === 'review' && location.hash.startsWith('#/rec')) goNext(); }
  };

  const goNext = () => {
    if (state === 'rec' || state === 'count') return;
    location.hash = '#/rec';
    route();
  };

  $('#listen').onclick = listen;
  $('#rec').onclick = record;
  $('#mine').onclick = () => {
    if (!lastPcm) return;
    audio.play(lastPcm, lastSr);
  };
  $('#next').onclick = goNext;
  if ($('#skip')) $('#skip').onclick = () => {
    const ss = session() || { count: 0, skipped: [] };
    ss.skipped.push(p.id); setSession(ss);
    goNext();
  };
  const key = (e) => {
    if (e.target.matches('input, textarea, select')) return;
    if (e.code === 'Space') { e.preventDefault(); if (!$('#rec').disabled) record(); }
    else if (e.key === 'p' || e.key === 'P') { if (!$('#listen').disabled) listen(); }
    else if (e.key === 'l' || e.key === 'L') { if (!$('#mine').disabled) $('#mine').click(); }
    else if (e.key === 'Enter') { if (!$('#next').disabled) goNext(); }
    else if (e.key === 'Escape') { if (state === 'rec' || state === 'count') { state = 'idle'; audio.cancelRec(); audio.hush(); setButtons(); $('#count').textContent = ''; $('#status').textContent = '中止しました'; } }
  };
  document.addEventListener('keydown', key);
  onLeave(() => document.removeEventListener('keydown', key));
}

function lyricsHtml(notes) {
  // 休み(息つぎ)のところにすきまを入れる
  return notes.map((n, i) => {
    const gap = i > 0 && n.beat > notes[i - 1].beat + notes[i - 1].beats + 0.01 ? '<span class="gap"></span>' : '';
    return `${gap}<span data-i="${i}" class="${n.kana === 'ー' ? 'cont' : ''}">${esc(n.kana)}</span>`;
  }).join('');
}

function f0Points(x, sr, shift = 0) {
  const y = yin(to16k(x, sr));
  const pts = [];
  for (let i = 0; i < y.f0.length; i++) if (y.f0[i] > 0) pts.push({ t: i * 0.01 + 0.0125 + shift, m: hzToMidi(y.f0[i]) });
  return pts;
}

/** 1回分の録音を調べて、注意点を返す */
function analyzeTake(x, sr, tl) {
  const flags = [];
  const noise = levelStats(x, Math.floor(sr * 0.05), Math.floor(sr * PRE * 0.9));
  const x16 = to16k(x, sr);
  const y = yin(x16);
  const cmp = comparePitch(y.f0, tl.notes.map((n) => ({ midi: n.midi, start: n.start, dur: n.dur })));
  const off = cmp.offset;
  const sing = levelStats(x, Math.floor(Math.max(0, tl.first + off - 0.3) * sr));
  const hop = 0.01;
  // 歌い出しが早すぎる・最後が切れた
  let early = 0, tail = 0;
  for (let i = 0; i < y.f0.length; i++) {
    const t = i * hop;
    if (y.f0[i] > 0 && t > PRE && t < tl.first + off - 0.3) early++;
    if (y.f0[i] > 0 && t > tl.total - 0.15) tail++;
  }
  const n = tl.notes.length;
  if (sing.clip > 3) flags.push(grade('bad', '音が割れています。マイクから少し離れるか、入力を下げて録り直してください。'));
  if (sing.peakDb < -28) flags.push(grade('bad', '声がとても小さいです。マイクの位置・入力を確かめてください。'));
  else if (sing.peakDb < -20) flags.push(grade('warn', `声が小さめです(最大 ${sing.peakDb.toFixed(0)} dB)。`));
  if (noise.rmsDb > -48) flags.push(grade('warn', `雑音が大きめです(${noise.rmsDb.toFixed(0)} dB)。音の出るものを止められれば止めてください。`));
  if (cmp.missing > Math.max(1, n * 0.25)) flags.push(grade('bad', `声が拾えていない音が ${cmp.missing} 個あります。歌詞をとばした・声が小さい・タイミングが大きくずれた可能性があります。`));
  else if (cmp.missing > 0) flags.push(grade('warn', `声が拾えていない音が ${cmp.missing} 個あります(ささやき声や子音だけの音なら問題ありません)。`));
  if (cmp.octaveRatio > 0.4) flags.push(grade('warn', 'お手本と1オクターブちがう高さで歌っているようです。出しにくいなら「音域」を設定し直してください。'));
  else if (cmp.inTuneRatio < 0.5 && cmp.missing <= n * 0.25) flags.push(grade('warn', `音の高さがお手本とずれている音が多いです(合っている音 ${Math.round(cmp.inTuneRatio * 100)}%)。お手本を聴き直してから録り直すと、あとの作業が楽になります。`));
  if (early > 20) flags.push(grade('warn', 'カウント中に声が入っています。歌い出しはカウントのあとです。'));
  if (tail > 5) flags.push(grade('bad', '最後の音が録音の終わりまで続いていて、切れています。最後の音は書いてある長さで止めてください。'));
  if (Math.abs(cmp.meanCents) > 40 && cmp.inTuneRatio >= 0.5) flags.push(grade('warn', `全体に${cmp.meanCents > 0 ? '高め' : '低め'}です(平均 ${Math.round(cmp.meanCents)} セント)。自然な範囲なら問題ありません。`));
  const level = flags.some((f) => f.level === 'bad') ? 'bad' : flags.some((f) => f.level === 'warn') ? 'warn' : 'ok';
  if (level === 'ok') flags.push(grade('ok', `問題なし(音の高さが合っている音 ${Math.round(cmp.inTuneRatio * 100)}%、最大 ${sing.peakDb.toFixed(1)} dB)`));
  const f0pts = [];
  for (let i = 0; i < y.f0.length; i++) if (y.f0[i] > 0) f0pts.push({ t: i * hop + 0.0125 - off, m: hzToMidi(y.f0[i]) });
  return { flags, level, offset: off, noiseDb: noise.rmsDb, peakDb: sing.peakDb, inTune: cmp.inTuneRatio, f0pts };
}

/** ピアノロール: お手本の音符と、歌った音の高さ */
function drawRoll(canvas, tl, { live, f0pts, playhead }) {
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (!w) return;
  canvas.width = w * dpr; canvas.height = h * dpr;
  const g = canvas.getContext('2d');
  g.scale(dpr, dpr);
  const ms = tl.notes.map((n) => n.midi);
  const lo = Math.min(...ms) - 3, hi = Math.max(...ms) + 3;
  const t0 = tl.first - 0.4, t1 = tl.end + 0.6;
  const X = (t) => ((t - t0) / (t1 - t0)) * w;
  const Y = (m) => h - ((m - lo) / (hi - lo)) * h;
  g.clearRect(0, 0, w, h);
  // 鍵盤の線
  for (let m = Math.ceil(lo); m <= hi; m++) {
    const black = [1, 3, 6, 8, 10].includes(((m % 12) + 12) % 12);
    g.fillStyle = black ? '#f4f1ec' : '#fff';
    g.fillRect(0, Y(m + 0.5), w, Y(m - 0.5) - Y(m + 0.5));
    if (m % 12 === 0) { g.fillStyle = '#bbb'; g.font = '10px sans-serif'; g.fillText(noteName(m), 4, Y(m) + 3); }
  }
  // 拍
  g.strokeStyle = '#eee';
  for (let t = tl.first; t <= tl.end + 0.01; t += tl.spb) { g.beginPath(); g.moveTo(X(t), 0); g.lineTo(X(t), h); g.stroke(); }
  // お手本の音符
  const nh = Math.max(8, (h / (hi - lo)) * 0.8);
  g.font = 'bold 13px sans-serif';
  tl.notes.forEach((n) => {
    g.fillStyle = '#d2553f33';
    g.strokeStyle = '#d2553f';
    const x = X(n.start), y = Y(n.midi) - nh / 2, ww = Math.max(4, X(n.start + n.dur) - x - 2);
    g.beginPath(); g.roundRect ? g.roundRect(x, y, ww, nh, 4) : g.rect(x, y, ww, nh); g.fill(); g.stroke();
    g.fillStyle = '#7a2a1c';
    g.fillText(n.kana, x + 3, y - 3);
  });
  // 歌った高さ
  const dots = (pts, color) => {
    g.fillStyle = color;
    for (const p of pts) if (p.m > lo - 1 && p.m < hi + 1) g.fillRect(X(p.t) - 1, Y(p.m) - 1, 2.5, 2.5);
  };
  if (f0pts) dots(f0pts, '#3a6ea5');
  else if (live && live.length) dots(live, '#3a6ea5');
  if (playhead >= 0) { g.strokeStyle = '#2b2622'; g.beginPath(); g.moveTo(X(playhead), 0); g.lineTo(X(playhead), h); g.stroke(); }
}

// ---------- じゆう録音 ----------
function renderFree() {
  main.innerHTML = `
    <h1>じゆう録音(おまけ)</h1>
    <p class="lead">好きな歌を<b>伴奏なし(アカペラ)</b>で歌って録ります。歌い慣れた歌には、あなたらしい歌い回しが一番よく出ます。課題フレーズを録り終えてから、全体の2〜3割くらいまでを目安に。</p>
    <div class="card">
      <ul class="muted small">
        <li>伴奏を聴きたいときは<b>ヘッドホンで</b>(音がマイクに入らないように)。</li>
        <li>1曲まるごとでなく、<b>1〜2分ずつ</b>区切って録ると、あとの作業が楽です。</li>
        <li>歌詞を<b>ひらがな</b>で書いておくと、学習の準備(ラベル付け)に使えます。</li>
        <li>録った歌声は学習用に自分で使うだけにしてください(歌詞・曲の著作権に注意)。</li>
      </ul>
      <div class="row"><input type="text" id="title" placeholder="メモ(曲名・どの部分か など)" class="grow"></div>
      <p style="margin:10px 0 4px"><b>歌詞(ひらがな)</b> <span class="muted small">任意</span></p>
      <textarea id="lyr" placeholder="きょうわ いいてんき …"></textarea>
      <div style="margin:10px 0">${meterHtml}</div>
      <div class="row"><button id="frec" class="rec big">● 録音開始</button><span id="ftime" class="count" style="font-size:28px"></span></div>
      <div id="fres"></div>
    </div>
    <h2>録ったもの</h2>
    <div id="flist"></div>
  `;
  let recording = false, startT = 0, timer = 0;
  const btn = $('#frec');
  const list = () => {
    $('#flist').innerHTML = frees.length ? `<table class="list"><tr><th>メモ</th><th>長さ</th><th>チェック</th><th></th></tr>${frees.slice().reverse().map((f) => `
      <tr><td>${esc(f.title || '(なし)')}<div class="muted small">${esc((f.lyrics || '').slice(0, 40))}</div></td><td>${f.duration.toFixed(0)}秒</td>
      <td>${f.flags.map((x) => `<span class="pill ${x.level}">${x.level === 'ok' ? 'OK' : x.level === 'warn' ? '注意' : '要確認'}</span>`).join(' ')}</td>
      <td><button data-play="${f.id}">▷</button> <button data-del="${f.id}">消す</button></td></tr>`).join('')}</table>` : '<p class="muted">まだありません。</p>';
    $('#flist').querySelectorAll('[data-play]').forEach((b) => b.addEventListener('click', async () => {
      if (!(await ensureMic())) return;
      const a = await store.get('audio', 'f:' + b.dataset.play);
      if (a) audio.play(int16ToFloat(a.pcm), a.sampleRate);
    }));
    $('#flist').querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', async () => {
      if (!confirm('この録音を消しますか?(元にもどせません)')) return;
      await store.delWithAudio('free', b.dataset.del, 'f:' + b.dataset.del);
      frees = frees.filter((f) => f.id !== b.dataset.del);
      updateTotal(); list();
    }));
  };
  list();
  btn.onclick = async () => {
    if (!(await ensureMic())) return;
    attachMeter($('.meter', main));
    if (!recording) {
      recording = true;
      startT = audio.startRec();
      btn.textContent = '■ 録音を止める';
      timer = setInterval(() => {
        const t = audio.now - startT;
        $('#ftime').textContent = `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
        if (t > 300) btn.click(); // 5分で区切る
      }, 250);
      onLeave(() => { clearInterval(timer); });
      return;
    }
    recording = false;
    clearInterval(timer);
    btn.disabled = true;
    const sr = audio.sampleRate;
    const x = await audio.stopRec();
    btn.disabled = false; btn.textContent = '● 録音開始'; $('#ftime').textContent = '';
    if (x.length < sr * 2) { toast('短すぎるので保存しませんでした'); return; }
    const st = levelStats(x);
    const flags = [];
    if (st.clip > 10) flags.push(grade('bad', '音が割れているところがあります。'));
    if (st.peakDb < -24) flags.push(grade('warn', '声が小さめです。'));
    if (!flags.length) flags.push(grade('ok', `問題なし(最大 ${st.peakDb.toFixed(1)} dB)`));
    const id = 'F' + new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
    const meta = { id, title: $('#title').value.trim(), lyrics: $('#lyr').value.trim(), sampleRate: sr, duration: x.length / sr, flags, at: Date.now(), exported: false, device: audio.deviceLabel };
    await store.putWithAudio('free', meta, { id: 'f:' + id, pcm: floatToInt16(x), sampleRate: sr });
    frees.push(meta);
    updateTotal();
    $('#fres').innerHTML = flags.map(resHtml).join('');
    list();
  };
}

// ---------- 書き出し ----------
async function renderExport() {
  const all = [...takes.values()].sort((a, b) => phrases.indexOf(phraseById.get(a.id)) - phrases.indexOf(phraseById.get(b.id)));
  const notExported = all.filter((t) => !t.exported).length + frees.filter((f) => !f.exported).length;
  const bad = all.filter((t) => t.level === 'bad');
  const warn = all.filter((t) => t.level === 'warn');
  let est = '';
  if (navigator.storage && navigator.storage.estimate) {
    const e = await navigator.storage.estimate();
    est = `ブラウザ内の使用量: ${(e.usage / 1e6).toFixed(0)} MB / 使える量の目安: ${(e.quota / 1e9).toFixed(1)} GB`;
  }
  main.innerHTML = `
    <h1>書き出し</h1>
    <p class="lead">録った声をZIPファイルにまとめてダウンロードします。学習に使うのはこのZIPです。<b>ブラウザのデータを消すと録音も消える</b>ので、こまめに書き出して、別の場所(クラウドや外付けディスク)にも保存してください。</p>
    <div class="card">
      <p>課題フレーズ <b>${all.length}</b> / ${phrases.length}、じゆう録音 <b>${frees.length}</b>、歌の長さ <b>${(sungSeconds() / 60).toFixed(1)} 分</b></p>
      <p class="muted small">${est}</p>
      <div class="row" style="margin-top:8px">
        <button id="exNew" class="primary" ${notExported ? '' : 'disabled'}>まだ書き出していない分(${notExported}件)</button>
        <button id="exAll" ${all.length + frees.length ? '' : 'disabled'}>全部まとめて</button>
        <span id="exMsg" class="muted"></span>
      </div>
      <p class="muted small">全部だと 1分あたり約6MB になります。</p>
    </div>
    <h2>見直し</h2>
    <p class="muted">✕(録り直しおすすめ)${bad.length}件 / △(注意)${warn.length}件。✕ は録り直すと学習の質が上がります。</p>
    <div class="row"><label><input type="checkbox" id="onlyBad" checked><span>✕ と △ だけ表示</span></label></div>
    <div id="tlist"></div>
    <h2>やり直したいとき</h2>
    <div class="card">
      <p class="muted small">環境(マイク・部屋)を大きく変えたときは、声の質がそろわなくなるので、最初から録り直すのも手です。書き出してから消してください。</p>
      <button id="wipe">録音をすべて消す</button>
    </div>
  `;
  const listEl = $('#tlist');
  const showList = () => {
    const only = $('#onlyBad').checked;
    const rows = all.filter((t) => !only || t.level !== 'ok');
    listEl.innerHTML = rows.length ? `<table class="list"><tr><th>番号</th><th>歌詞</th><th>チェック</th><th></th></tr>${rows.map((t) => `
      <tr><td class="small">${t.id}</td><td>${esc(t.text)}</td>
      <td>${t.flags.filter((f) => f.level !== 'ok').map((f) => `<div class="res ${f.level} small"><b>${f.level === 'bad' ? '✕' : '△'}</b><span>${f.text}</span></div>`).join('') || '<span class="pill ok">OK</span>'}</td>
      <td><a class="btn" href="#/rec?id=${t.id}">聴く・録り直す</a></td></tr>`).join('')}</table>` : '<p class="muted">表示するものはありません。</p>';
  };
  $('#onlyBad').onchange = showList;
  showList();
  $('#exNew').onclick = () => doExport(false);
  $('#exAll').onclick = () => doExport(true);
  $('#wipe').onclick = async () => {
    if (!confirm('録音をすべて消します。書き出したZIPは消えません。よろしいですか?')) return;
    if (!confirm('本当に消しますか?(元にもどせません)')) return;
    for (const t of takes.values()) await store.delWithAudio('takes', t.id, 't:' + t.id);
    for (const f of frees) await store.delWithAudio('free', f.id, 'f:' + f.id);
    takes = new Map(); frees = [];
    updateTotal(); route();
  };
}

async function doExport(everything) {
  const msg = $('#exMsg');
  main.querySelectorAll('button').forEach((b) => { b.disabled = true; });
  try {
    const list = [...takes.values()].filter((t) => everything || !t.exported);
    const flist = frees.filter((f) => everything || !f.exported);
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace('T', '_').slice(0, 15);
    const root = `utagoe_${stamp}/`;
    const zip = new ZipWriter();
    const csv = ['name,text,ph_seq,note_seq,note_dur,note_slur,ok'];
    let i = 0;
    for (const t of list) {
      msg.textContent = `まとめています… ${++i} / ${list.length + flist.length}`;
      if (i % 10 === 0) await sleep(0);
      const a = await store.get('audio', 't:' + t.id);
      if (!a) continue;
      zip.add(`${root}wavs/${t.id}.wav`, wavBytes(a.pcm, a.sampleRate));
      zip.add(`${root}labels/${t.id}.json`, JSON.stringify(labelJson(t), null, 1));
      csv.push(csvRow(t));
    }
    for (const f of flist) {
      msg.textContent = `まとめています… ${++i} / ${list.length + flist.length}`;
      const a = await store.get('audio', 'f:' + f.id);
      if (!a) continue;
      zip.add(`${root}free/${f.id}.wav`, wavBytes(a.pcm, a.sampleRate));
      zip.add(`${root}free/${f.id}.txt`, `${f.title || ''}\n${f.lyrics || ''}\n`);
    }
    zip.add(`${root}transcriptions.csv`, csv.join('\n') + '\n');
    zip.add(`${root}info.json`, JSON.stringify({
      kit: 'utagoe-kit', version: VERSION, exportedAt: new Date().toISOString(), partial: !everything,
      range: settings.range, environment: stripEnv(settings.env), phonemes: ALL_PHONEMES,
      counts: { phrases: list.length, free: flist.length },
    }, null, 1));
    zip.add(`${root}README.txt`, EXPORT_README);
    const blob = zip.blob();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `utagoe_${stamp}.zip`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    for (const t of list) { t.exported = true; await store.put('takes', t); }
    for (const f of flist) { f.exported = true; await store.put('free', f); }
    toast(`書き出しました(${(blob.size / 1e6).toFixed(0)} MB)`);
  } catch (e) {
    console.error(e);
    toast(`書き出しに失敗しました: ${e.message}`, 8000);
  }
  renderExport();
}

function stripEnv(e) {
  if (!e) return null;
  const { quiet, voice, leak, room, ...rest } = e;
  return rest;
}

function labelJson(t) {
  return {
    name: t.id, text: t.text, kana: t.kana, style: t.style, band: t.band, bpm: t.bpm,
    sample_rate: t.sampleRate, duration: +t.duration.toFixed(3), level: t.level,
    flags: t.flags.filter((f) => f.level !== 'ok').map((f) => f.text),
    notes: t.notes.map((n) => ({ ...n, note: noteName(n.midi) })),
    note_times: '音声の先頭からの秒。お手本どおりの時刻を、歌い出しのずれ分だけ全体に動かしたもの(おおよそ)',
  };
}

function csvRow(t) {
  // DiffSinger の transcriptions.csv に近い形(ph_dur はアラインメントで作る)
  const ph = ['SP'], ns = ['rest'], nd = [], slur = [0];
  let cur = 0;
  const first = t.notes[0];
  nd.push(first.start);
  cur = first.start;
  t.notes.forEach((n, i) => {
    if (n.start - cur > 0.02 && i > 0) { ph.push('SP'); ns.push('rest'); nd.push(n.start - cur); slur.push(0); }
    ph.push(...n.ph);
    ns.push(noteName(n.midi)); nd.push(n.dur); slur.push(n.kana === 'ー' ? 1 : 0);
    cur = n.start + n.dur;
  });
  ph.push('SP'); ns.push('rest'); nd.push(Math.max(0, t.duration - cur)); slur.push(0);
  const q = (s) => `"${String(s).replace(/"/g, '""')}"`;
  return [t.id, q(t.kana.replace(/\s+/g, ' ')), q(ph.join(' ')), q(ns.join(' ')), q(nd.map((d) => d.toFixed(3)).join(' ')), q(slur.join(' ')), t.level].join(',');
}

const EXPORT_README = `うたごえ録音キット 書き出しデータ
================================

wavs/           課題フレーズの録音(モノラル・16bit)。ファイル名 = フレーズ番号
labels/         各フレーズの情報(歌詞・音素・音符の高さと、だいたいの時刻)
transcriptions.csv  全フレーズの一覧(DiffSinger の形式に近いもの)
                  ph_seq   … 音素の並び(SP = 休み)
                  note_seq … 音符の高さ(rest = 休み)
                  note_dur … 音符の長さ(秒、だいたい)
                  ok       … ok / warn(注意) / bad(録り直しおすすめ)
free/           じゆう録音(歌詞のメモつき)
info.json       音域・録音環境のチェック結果

番号の見方: L=歌詞フレーズ D=発声練習 T=ロングトーン、_の後ろは「周回+音域(l/m/h)」

・「まだ書き出していない分」で書き出したZIPは、前のZIPと合わせて使います(フォルダを1つにまとめればOK)。
・音符の時刻は「お手本どおりに歌った」とした場合のおおよその値です。
  学習の前に、音素の位置合わせ(アラインメント)で正確な時刻を作ります。
・bad のものは学習から外すか、録り直してください。
`;

// ---------- はじめ ----------
async function init() {
  const s = await store.getKV('settings');
  if (s) settings = { ...settings, ...s };
  const tl = await store.all('takes');
  takes = new Map(tl.map((t) => [t.id, t]));
  frees = await store.all('free');
  updateTotal();
  window.addEventListener('hashchange', route);
  if (!window.isSecureContext) {
    main.innerHTML = '<div class="card"><b>https で開いてください。</b>マイクは https のページでしか使えません。</div>';
    return;
  }
  route();
}
init().catch((e) => { console.error(e); main.innerHTML = `<div class="card">読み込みに失敗しました: ${esc(e.message)}</div>`; });

// テスト用
window.__utagoe = { audio, phrases, analyzeTake, timeline, composeMelody, get takes() { return takes; }, get settings() { return settings; } };

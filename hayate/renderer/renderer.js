// 操作パネルの動き
const api = window.hayate;
const $ = (id) => document.getElementById(id);
const log = $('log');
const input = $('input');
let running = false;
let aiEl = null; // 流れてくる返事を足していく要素
let updEl = null;
let askId = 0;

function add(cls, text) {
  const el = document.createElement('div');
  el.className = 'msg ' + cls;
  el.textContent = text;
  log.appendChild(el);
  log.scrollTop = log.scrollHeight;
  return el;
}

function setRunning(v, statusText) {
  running = v;
  $('dot').className = 'dot' + (v ? ' run' : '');
  $('stopBtn').hidden = !v;
  $('goBtn').textContent = v ? '追加' : '実行';
  if (statusText) $('status').textContent = statusText;
}

api.onEvent((ev) => {
  switch (ev.kind) {
    case 'status':
      setRunning(true, ev.text);
      break;
    case 'text':
      updEl = null;
      if (!aiEl) aiEl = add('ai', '');
      aiEl.textContent += ev.text;
      log.scrollTop = log.scrollHeight;
      break;
    case 'update':
      aiEl = null;
      if (!updEl) updEl = add('update', '');
      updEl.textContent += ev.text;
      log.scrollTop = log.scrollHeight;
      break;
    case 'action':
      aiEl = null;
      updEl = null;
      add('action', '▸ ' + ev.text);
      $('status').textContent = ev.text;
      break;
    case 'error':
      aiEl = updEl = null;
      add('error', ev.text);
      setRunning(false, 'エラー');
      $('dot').className = 'dot err';
      break;
    case 'done':
      aiEl = updEl = null;
      add('done', '✓ ' + ev.text);
      setRunning(false, '待機中');
      break;
  }
});

api.onAsk((q) => {
  askId = q.id;
  const box = $('ask');
  box.hidden = false;
  box.className = q.kind;
  $('askText').textContent = (q.kind === 'confirm' ? '実行してよいですか?\n' : '質問: ') + q.text;
  $('askYes').textContent = q.kind === 'confirm' ? '実行する' : '答える';
  $('askNo').textContent = q.kind === 'confirm' ? 'やめる' : '答えない';
  $('askInput').value = '';
  if (q.kind === 'question') $('askInput').focus();
  else $('askYes').focus();
});
function answer(ok) {
  $('ask').hidden = true;
  const text = $('askInput').value.trim();
  add('user', ok ? (text || '実行する') : 'やめる' + (text ? ': ' + text : ''));
  api.answer(askId, ok, text);
}
$('askYes').onclick = () => answer(true);
$('askNo').onclick = () => answer(false);
$('askInput').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') answer(true);
});

$('form').addEventListener('submit', (e) => {
  e.preventDefault();
  const text = input.value.trim();
  if (!text) return;
  $('hint').hidden = true;
  add('user', text);
  aiEl = updEl = null;
  input.value = '';
  setRunning(true, '準備中…');
  api.run(text);
});
input.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    $('form').requestSubmit();
  }
  if (e.key === 'Escape' && running) api.stop();
});
$('stopBtn').onclick = () => api.stop();
$('micBtn').onclick = async () => {
  input.focus();
  const r = await api.dictate();
  if (r !== true) add('error', '音声入力を開けませんでした: ' + r);
};
$('newBtn').onclick = () => {
  if (running) return;
  api.reset();
  log.querySelectorAll('.msg').forEach((m) => m.remove());
  $('hint').hidden = false;
};
$('hideBtn').onclick = () => api.hide();
api.onFocus(() => input.focus());

// ---------- 設定 ----------
async function loadSettings() {
  const s = await api.getSettings();
  $('modelSel').value = s.model;
  $('effortSel').value = s.effort;
  $('fastChk').checked = s.fast;
  $('keyState').textContent = s.hasKey ? 'キーは保存済み(変えるときだけ入力)' : 'まだキーがありません';
  $('hint').innerHTML =
    `やってほしいことを書いて <b>Enter</b>。AI がこの PC の画面を見て、マウスとキーボードで作業します。<br>` +
    `<b>🎤</b> で声でも入力できます(Windows の音声入力)。<br>` +
    `<b>${s.showKey}</b> でこのパネルを出す ・ <b>${s.stopKey}</b> でいつでも止める<br>` +
    `メッセージの送信・削除・購入などの前には、必ず確認を求めます。` +
    (s.hasKey ? '' : '<br><br>最初に ⚙ から API キーを設定してください。');
  return s;
}
$('setBtn').onclick = () => {
  $('keyInput').value = '';
  $('settings').hidden = false;
};
$('setClose').onclick = () => ($('settings').hidden = true);
$('setSave').onclick = async () => {
  const p = { model: $('modelSel').value, effort: $('effortSel').value, fast: $('fastChk').checked };
  const k = $('keyInput').value.trim();
  if (k) p.apiKey = k;
  try {
    await api.saveSettings(p);
    $('settings').hidden = true;
    await loadSettings();
  } catch (e) {
    $('keyState').textContent = '保存できませんでした: ' + e.message;
  }
};
$('quitBtn').onclick = () => api.quit();

loadSettings().then((s) => {
  if (!s.hasKey) $('settings').hidden = false;
  input.focus();
});

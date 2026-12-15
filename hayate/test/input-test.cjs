// Windows で入力部品が動くかを確かめる(GitHub Actions の Windows で実行)
const { WinInput } = require('../dist/wininput.js');
(async () => {
  const io = new WinInput();
  const t0 = Date.now();
  await io.start();
  console.log('起動', Date.now() - t0, 'ms');
  const s = await io.screenSize();
  console.log('画面', s);
  if (!(s.w > 0 && s.h > 0)) throw new Error('画面の大きさが取れない');
  const tx = Math.round(s.w * 0.3), ty = Math.round(s.h * 0.4);
  await io.move(tx, ty);
  const c = await io.cursor();
  console.log('カーソル', c, '目標', tx, ty);
  if (Math.abs(c.x - tx) > 2 || Math.abs(c.y - ty) > 2) throw new Error('マウスが目標に動いていない');
  const t1 = Date.now();
  await io.key('shift');
  await io.key('ctrl+shift', 2);
  await io.type('abc こんにちは');
  await io.scroll('down', 1, '');
  console.log('キー・入力・スクロール OK', Date.now() - t1, 'ms');
  let bad = false;
  try { await io.key('nosuchkey'); } catch (e) { bad = true; console.log('不明なキーはエラー:', e.message); }
  if (!bad) throw new Error('不明なキーでエラーにならない');
  io.stop();
  console.log('ALL OK');
})().catch((e) => { console.error(e); process.exit(1); });
